'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, Check, CheckCircle2, Copy, Loader2, Mail, Send } from 'lucide-react';
import { EmailAddress } from '@/components/ui/email-address';
import { profile } from '@/data/profile';
import {
  CONTACT_FIELD_ORDER,
  CONTACT_LIMITS,
  contactSchema,
  extractContactFieldErrors,
  getContactValidationBanner,
  resolveContactBannerFromParams,
  type ContactFieldErrors,
  type ContactFieldName,
} from '@/lib/contact';
import { cn } from '@/lib/utils';

type BannerState = {
  status: 'idle' | 'success' | 'error';
  feedback: string;
};

type FocusTarget = ContactFieldName | 'result';

const emptyDraft = { name: '', email: '', message: '', website: '' };
const idleBanner: BannerState = { status: 'idle', feedback: '' };
const CONTACT_DRAFT_STORAGE_KEY = 'portfolio_contact_draft_v1';

interface StoredContactDraft {
  name: string;
  email: string;
  message: string;
}

type SessionDraftState =
  | { status: 'value'; draft: StoredContactDraft }
  | { status: 'empty' }
  | { status: 'unavailable' };

type PreHydrationDirtyMap = Partial<Record<ContactFieldName, boolean>>;

declare global {
  interface Window {
    __contactPreHydrationDirty?: PreHydrationDirtyMap;
    __contactPreHydrationCleanup?: () => void;
  }
}

function readSessionDraftState(): SessionDraftState {
  let raw: string | null;
  try {
    raw = window.sessionStorage.getItem(CONTACT_DRAFT_STORAGE_KEY);
  } catch {
    return { status: 'unavailable' };
  }

  if (!raw) return { status: 'empty' };

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { status: 'empty' };
    }
    const record = parsed as Record<string, unknown>;
    const name = typeof record.name === 'string' ? record.name : '';
    const email = typeof record.email === 'string' ? record.email : '';
    const message = typeof record.message === 'string' ? record.message : '';
    if (!name && !email && !message) return { status: 'empty' };
    return { status: 'value', draft: { name, email, message } };
  } catch {
    return { status: 'empty' };
  }
}

function isBackForwardNavigation(): boolean {
  try {
    const entry = performance.getEntriesByType('navigation')[0] as
      | PerformanceNavigationTiming
      | undefined;
    return entry?.type === 'back_forward';
  } catch {
    return false;
  }
}

function writeSessionDraft(draft: StoredContactDraft): void {
  try {
    if (!draft.name && !draft.email && !draft.message) {
      window.sessionStorage.removeItem(CONTACT_DRAFT_STORAGE_KEY);
      return;
    }
    window.sessionStorage.setItem(
      CONTACT_DRAFT_STORAGE_KEY,
      JSON.stringify({
        name: draft.name,
        email: draft.email,
        message: draft.message,
      })
    );
  } catch {
    // Ignore storage quota or restricted privacy mode failures
  }
}

function clearSessionDraft(): void {
  try {
    window.sessionStorage.removeItem(CONTACT_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function parseContactFieldErrors(raw: unknown): ContactFieldErrors {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const record = raw as Record<string, unknown>;
  const result: ContactFieldErrors = {};
  for (const field of CONTACT_FIELD_ORDER) {
    const val = record[field];
    if (typeof val === 'string' && val.trim().length > 0) {
      result[field] = val;
    }
  }
  return result;
}

interface ContactFormProps {
  initialStatus?: string;
  initialCode?: string;
}

export function ContactForm({ initialStatus, initialCode }: ContactFormProps) {
  const initialBanner = resolveContactBannerFromParams(initialStatus, initialCode, profile.email);
  const initialBannerIsSuccess = initialBanner.status === 'success';

  const [draft, setDraft] = useState(emptyDraft);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const { name, email, message, website } = draft;
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverBanner, setServerBanner] = useState<BannerState>(initialBanner);
  const [serverFieldErrors, setServerFieldErrors] = useState<ContactFieldErrors>({});
  const [pendingFocusTarget, setPendingFocusTarget] = useState<FocusTarget | null>(null);
  const [copied, setCopied] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const formRef = useRef<HTMLFormElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const leftForm = useRef(false);

  const validation = hasSubmitted ? contactSchema.safeParse(draft) : null;
  const fieldErrors =
    validation && !validation.success
      ? { ...serverFieldErrors, ...extractContactFieldErrors(validation.error) }
      : serverFieldErrors;
  const validationBanner = getContactValidationBanner(fieldErrors);
  const displayStatus: 'idle' | 'submitting' | 'success' | 'error' = isSubmitting
    ? 'submitting'
    : validationBanner
      ? 'error'
      : serverBanner.status;
  const displayFeedback = validationBanner || serverBanner.feedback;

  // The browser can restore DOM values independently of React, even when state is unchanged.
  const applyDraft = useCallback((next: typeof emptyDraft) => {
    const fields = { name: nameRef.current, email: emailRef.current, message: messageRef.current };
    for (const key of CONTACT_FIELD_ORDER) {
      const field = fields[key];
      if (field && field.value !== next[key]) field.value = next[key];
    }
    draftRef.current = next;
    setDraft(next);
  }, []);

  // Synchronize pre-hydration user input, browser autofill, and Back/Forward
  // history restores against sessionStorage so fresh edits are never lost and
  // stale Chromium textarea history snapshots never resurrect old/sent messages.
  useLayoutEffect(() => {
    const dirty: PreHydrationDirtyMap = window.__contactPreHydrationDirty
      ? { ...window.__contactPreHydrationDirty }
      : {};
    window.__contactPreHydrationCleanup?.();

    const domName = nameRef.current?.value ?? '';
    const domEmail = emailRef.current?.value ?? '';
    const domMessage = messageRef.current?.value ?? '';
    const hasDomInput = Boolean(domName || domEmail || domMessage);
    const hasPreHydrationDirty = Boolean(dirty.name || dirty.email || dirty.message);
    const backForward = isBackForwardNavigation();
    const storageState = readSessionDraftState();
    const restored = storageState.status === 'value' ? storageState.draft : null;

    // 1. User actively typed or browser fired input/change autofill before hydration.
    if (hasPreHydrationDirty) {
      const nextDraft = backForward
        ? {
            ...emptyDraft,
            name: dirty.name ? domName : (restored?.name ?? ''),
            email: dirty.email ? domEmail : (restored?.email ?? ''),
            message: dirty.message ? domMessage : (restored?.message ?? ''),
          }
        : {
            ...emptyDraft,
            name: domName,
            email: domEmail,
            message: domMessage,
          };
      applyDraft(nextDraft);
      writeSessionDraft(nextDraft);
      return;
    }

    // 2. Confirmed server-side no-JS redirect (?status=sent): clear any leftover draft.
    if (initialBannerIsSuccess) {
      clearSessionDraft();
      applyDraft({ ...emptyDraft });
      return;
    }

    // 3. Back/Forward history restoration without pre-hydration edits:
    //    sessionStorage is authoritative over stale Chromium textarea history.
    if (backForward) {
      if (storageState.status === 'value') {
        applyDraft({ ...emptyDraft, ...storageState.draft });
      } else if (storageState.status === 'empty') {
        applyDraft({ ...emptyDraft });
      } else if (hasDomInput) {
        applyDraft({ ...emptyDraft, name: domName, email: domEmail, message: domMessage });
      }
      return;
    }

    // 4. Normal navigate / reload with silent DOM values (e.g. silent autofill).
    if (hasDomInput) {
      const isPartialBrowserRestoreOfSavedDraft =
        restored !== null &&
        (!domName || domName === restored.name) &&
        (!domEmail || domEmail === restored.email) &&
        (!domMessage || domMessage === restored.message);

      const nextDraft = isPartialBrowserRestoreOfSavedDraft
        ? { ...emptyDraft, ...restored }
        : { ...emptyDraft, name: domName, email: domEmail, message: domMessage };

      applyDraft(nextDraft);
      writeSessionDraft(nextDraft);
      return;
    }

    // 5. Empty DOM on normal navigate / reload: restore latest saved draft if present.
    if (restored) {
      applyDraft({ ...emptyDraft, ...restored });
    }
  }, [applyDraft, initialBannerIsSuccess]);

  useEffect(() => {
    setHydrated(true);

    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      const storageState = readSessionDraftState();
      if (storageState.status === 'unavailable') return;
      const previous = draftRef.current;
      const saved = storageState.status === 'value' ? storageState.draft : emptyDraft;
      if (CONTACT_FIELD_ORDER.every((field) => previous[field] === saved[field])) {
        // Keep the current receipt, validation and any active submission's snapshot.
        applyDraft(previous);
        return;
      }

      // BFCache also restores the previous document's feedback and pending work.
      // Neither belongs to a different draft edited in another history entry.
      requestRef.current?.abort();
      requestRef.current = null;
      setIsSubmitting(false);
      setHasSubmitted(false);
      setServerBanner(idleBanner);
      setServerFieldErrors({});
      setPendingFocusTarget(null);
      applyDraft({ ...emptyDraft, ...saved });
    };
    window.addEventListener('pageshow', handlePageShow);

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      const hadContactParams =
        url.searchParams.has('status') ||
        url.searchParams.has('code') ||
        url.hash === '#contact-result';
      if (hadContactParams) {
        url.searchParams.delete('status');
        url.searchParams.delete('code');
        if (url.hash === '#contact-result') {
          url.hash = '';
        }
        window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
      }
    }
    return () => {
      window.removeEventListener('pageshow', handlePageShow);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, [applyDraft]);

  useEffect(() => () => requestRef.current?.abort(), []);

  // The disabled fieldset can temporarily move focus to BODY. Only restore it
  // after React unlocks the inputs, and only if the user stayed in the form.
  useLayoutEffect(() => {
    if (isSubmitting || !pendingFocusTarget) return;
    const active = document.activeElement;
    if (
      !leftForm.current &&
      (!active || active === document.body || formRef.current?.contains(active))
    ) {
      const targets = { name: nameRef, email: emailRef, message: messageRef, result: resultRef };
      targets[pendingFocusTarget].current?.focus();
    }
    setPendingFocusTarget(null);
  }, [isSubmitting, pendingFocusTarget]);

  function editField(field: ContactFieldName, value: string) {
    const nextDraft = { ...draftRef.current, [field]: value };
    draftRef.current = nextDraft;
    setDraft(nextDraft);
    writeSessionDraft(nextDraft);
    setServerBanner(idleBanner);
    if (serverFieldErrors[field]) {
      setServerFieldErrors((current) => ({ ...current, [field]: undefined }));
    }
  }

  async function handleCopyEmail() {
    try {
      await navigator.clipboard.writeText(profile.email);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      window.location.href = `mailto:${profile.email}`;
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isSubmitting || requestRef.current) return;

    const snapshot = draft;
    setHasSubmitted(true);
    setServerBanner(idleBanner);
    const parsed = validation ?? contactSchema.safeParse(snapshot);
    if (!parsed.success) {
      const errors = extractContactFieldErrors(parsed.error);
      const first = CONTACT_FIELD_ORDER.find((field) => errors[field] || serverFieldErrors[field]);
      if (first) {
        const fields = { name: nameRef, email: emailRef, message: messageRef };
        fields[first].current?.focus();
      }
      return;
    }

    const controller = new AbortController();
    requestRef.current = controller;
    leftForm.current = false;
    function trackFocus(event: FocusEvent) {
      if (
        event.target instanceof Node &&
        event.target !== document.body &&
        !formRef.current?.contains(event.target)
      ) {
        leftForm.current = true;
      }
    }
    document.addEventListener('focusin', trackFocus, { signal: controller.signal });
    setServerFieldErrors({});
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(snapshot),
      });

      let rawData: unknown = null;
      try {
        rawData = await res.json();
      } catch {
        rawData = null;
      }

      if (controller.signal.aborted) return;

      const record =
        rawData && typeof rawData === 'object' && !Array.isArray(rawData)
          ? (rawData as Record<string, unknown>)
          : null;
      const isConfirmedSuccess = res.ok && record !== null && record.ok === true;

      if (!isConfirmedSuccess) {
        const nextFieldErrors =
          record && record.ok === false ? parseContactFieldErrors(record.fieldErrors) : {};
        const first = CONTACT_FIELD_ORDER.find((field) => nextFieldErrors[field]);
        const serverErrorMessage =
          record &&
          record.ok === false &&
          typeof record.error === 'string' &&
          record.error.trim().length > 0
            ? record.error
            : undefined;
        setServerFieldErrors(nextFieldErrors);
        setServerBanner(
          first
            ? idleBanner
            : {
                status: 'error',
                feedback:
                  serverErrorMessage ??
                  `Could not send message right now. Please email me directly at ${profile.email}.`,
              }
        );

        setPendingFocusTarget(first ?? 'result');
        return;
      }

      const confirmedMessage =
        typeof record.message === 'string' && record.message.trim().length > 0
          ? record.message
          : 'Message sent! Thanks for reaching out — I usually reply within 1–2 business days.';

      setServerBanner({
        status: 'success',
        feedback: confirmedMessage,
      });

      // Clear storage and form state only if the user has not edited the draft since submit
      if (draftRef.current === snapshot) {
        clearSessionDraft();
        draftRef.current = emptyDraft;
        setDraft(emptyDraft);
      }
      setHasSubmitted(false);
      setPendingFocusTarget('result');
    } catch {
      if (controller.signal.aborted) return;
      setServerBanner({
        status: 'error',
        feedback: `Network error while sending. Your draft is safe — please retry or email me directly at ${profile.email}.`,
      });
      setPendingFocusTarget('result');
    } finally {
      document.removeEventListener('focusin', trackFocus);
      if (requestRef.current === controller) {
        requestRef.current = null;
        if (!controller.signal.aborted) setIsSubmitting(false);
      }
    }
  }

  return (
    <div className="space-y-8">
      {/* Direct Email Card — Copy button is rendered only after hydration so no-JS has no dead controls */}
      <div className="flex min-w-0 flex-col justify-between gap-4 @min-[40rem]/page:flex-wrap rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 compact:px-[5vw] @min-[40rem]/page:flex-row @min-[40rem]/page:items-center">
        <div className="flex min-w-0 items-center gap-3.5 compact:flex-wrap">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent-glow)] text-[var(--accent-secondary)]">
            <Mail className="h-4 w-4" />
          </div>
          <div className="min-w-max max-w-full compact:min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
              Direct Email
            </p>
            <a
              href={`mailto:${profile.email}`}
              className="select-all compact:[overflow-wrap:anywhere] font-mono text-sm font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)]"
            >
              <EmailAddress />
            </a>
          </div>
        </div>

        {hydrated ? (
          <button
            type="button"
            onClick={handleCopyEmail}
            className="btn-tactile inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-primary)] px-4 compact:px-[5vw] py-2 font-mono text-xs text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-secondary)]" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                Copy Email
              </>
            )}
          </button>
        ) : (
          <a
            href={`mailto:${profile.email}`}
            className="btn-tactile inline-flex items-center justify-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-primary)] px-4 compact:px-[5vw] py-2 font-mono text-xs text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
          >
            <Mail className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
            Email Directly
          </a>
        )}
      </div>

      {/* Contact Form — multipart/form-data POST keeps UTF-8 Vietnamese payloads compact & leak-free when JS is off */}
      <form
        ref={formRef}
        method="post"
        action="/api/contact"
        encType="multipart/form-data"
        onSubmit={handleSubmit}
        aria-busy={isSubmitting}
        noValidate={hydrated}
        className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/75 px-6 compact:px-[5vw] py-6 @min-[48rem]/page:p-8"
      >
        {/* Top result anchor so no-JS 303 redirects to #contact-result land directly on feedback */}
        <div
          ref={resultRef}
          id="contact-result"
          tabIndex={-1}
          className={cn(
            'min-w-0 scroll-mt-24 [overflow-wrap:anywhere] focus:outline-none',
            displayStatus === 'success' || displayStatus === 'error' ? 'mb-5' : ''
          )}
        >
          {displayStatus === 'success' ? (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-wrap items-start gap-2.5 rounded-[var(--radius-sm)] border border-[var(--border-accent)] bg-[var(--accent-glow)]/50 p-4 compact:px-[4vw] font-mono text-xs text-[var(--text-primary)]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-secondary)]" />
              <span className="min-w-0 flex-1 compact:basis-[9rem]">{displayFeedback}</span>
            </div>
          ) : null}

          {displayStatus === 'error' ? (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-[var(--radius-sm)] border border-[var(--border-danger)] bg-[var(--bg-danger)] p-4 compact:px-[4vw] font-mono text-xs text-[var(--text-danger)]"
            >
              <div className="flex min-w-0 flex-wrap items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1 compact:basis-[9rem] leading-relaxed">{displayFeedback}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 pl-6 compact:pl-0">
                <a
                  href={`mailto:${profile.email}`}
                  className="inline-flex min-w-0 max-w-full items-center gap-1.5 compact:gap-[2vw] rounded-full border border-[var(--border-danger)] bg-[var(--bg-surface)] px-3 compact:px-[3vw] py-1.5 font-mono text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)]"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0" />
                  Email Directly
                </a>
                {hydrated ? (
                  <button
                    type="button"
                    onClick={handleCopyEmail}
                    className="inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1.5 compact:gap-[2vw] rounded-full border border-[var(--border-danger)] bg-[var(--bg-surface)] px-3 compact:px-[3vw] py-1.5 font-mono text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)]"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-secondary)]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 shrink-0" />
                    )}
                    {copied ? 'Copied!' : 'Copy Email'}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        <fieldset disabled={isSubmitting} className="min-w-0 space-y-5 disabled:opacity-80">
          {/* Honeypot hidden field */}
          <input
            type="text"
            name="website"
            value={website}
            onChange={(e) => setDraft({ ...draft, website: e.target.value })}
            tabIndex={-1}
            autoComplete="off"
            className="hidden"
            aria-hidden="true"
          />

          <div className="grid grid-cols-1 gap-5 @min-[40rem]/page:grid-cols-2">
            <div className="space-y-2">
              <label
                htmlFor="contact-name"
                className="block font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)]"
              >
                Your Name
              </label>
              <input
                ref={nameRef}
                id="contact-name"
                name="name"
                type="text"
                required
                minLength={CONTACT_LIMITS.nameMin}
                maxLength={CONTACT_LIMITS.nameMax}
                autoComplete="name"
                value={name}
                onChange={(e) => editField('name', e.target.value)}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={fieldErrors.name ? 'contact-name-error' : undefined}
                placeholder="Jane Doe / Recruiting Team"
                className={cn(
                  'w-full rounded-[var(--radius-sm)] border bg-[var(--bg-primary)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none disabled:cursor-not-allowed',
                  fieldErrors.name
                    ? 'border-[var(--border-danger)] focus:border-[var(--text-danger)]'
                    : 'border-[var(--border-strong)] focus:border-[var(--accent-primary)]'
                )}
              />
              {fieldErrors.name ? (
                <p id="contact-name-error" className="font-mono text-xs text-[var(--text-danger)]">
                  {fieldErrors.name}
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <label
                htmlFor="contact-email"
                className="block font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)]"
              >
                Email Address
              </label>
              <input
                ref={emailRef}
                id="contact-email"
                name="email"
                type="email"
                required
                maxLength={CONTACT_LIMITS.emailMax}
                autoComplete="email"
                value={email}
                onChange={(e) => editField('email', e.target.value)}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'contact-email-error' : undefined}
                placeholder="jane@company.com"
                className={cn(
                  'w-full rounded-[var(--radius-sm)] border bg-[var(--bg-primary)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none disabled:cursor-not-allowed',
                  fieldErrors.email
                    ? 'border-[var(--border-danger)] focus:border-[var(--text-danger)]'
                    : 'border-[var(--border-strong)] focus:border-[var(--accent-primary)]'
                )}
              />
              {fieldErrors.email ? (
                <p id="contact-email-error" className="font-mono text-xs text-[var(--text-danger)]">
                  {fieldErrors.email}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="contact-message"
                className="block font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)]"
              >
                Message
              </label>
              {message.length > 3200 ? (
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  {message.length.toLocaleString('en-US')} /{' '}
                  {CONTACT_LIMITS.messageMax.toLocaleString('en-US')}
                </span>
              ) : null}
            </div>
            <textarea
              ref={messageRef}
              id="contact-message"
              name="message"
              required
              minLength={CONTACT_LIMITS.messageMin}
              maxLength={CONTACT_LIMITS.messageMax}
              rows={5}
              value={message}
              onChange={(e) => editField('message', e.target.value)}
              aria-invalid={Boolean(fieldErrors.message)}
              aria-describedby={fieldErrors.message ? 'contact-message-error' : undefined}
              placeholder="Tell me about the role, team, or technical problem you're working on..."
              className={cn(
                'w-full resize-y rounded-[var(--radius-sm)] border bg-[var(--bg-primary)] px-4 py-3 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none disabled:cursor-not-allowed',
                fieldErrors.message
                  ? 'border-[var(--border-danger)] focus:border-[var(--text-danger)]'
                  : 'border-[var(--border-strong)] focus:border-[var(--accent-primary)]'
              )}
            />
            {fieldErrors.message ? (
              <p id="contact-message-error" className="font-mono text-xs text-[var(--text-danger)]">
                {fieldErrors.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <p className="font-mono text-[11px] text-[var(--text-muted)]">
              Typical response time: 1–2 business days
            </p>

            <button
              type="submit"
              disabled={isSubmitting}
              className="btn-tactile inline-flex max-w-full cursor-pointer items-center gap-2 rounded-full bg-[var(--accent-primary)] px-6 compact:px-[5vw] py-3 font-mono text-xs font-bold uppercase tracking-wider text-[var(--accent-primary-fg)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5 shrink-0" />
                  Send Message
                </>
              )}
            </button>
          </div>
        </fieldset>
      </form>
    </div>
  );
}
