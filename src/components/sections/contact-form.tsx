'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Mail,
  Send,
} from 'lucide-react';
import { profile } from '@/data/profile';
import {
  CONTACT_LIMITS,
  contactSchema,
  extractContactFieldErrors,
  getContactValidationBanner,
  resolveContactBannerFromParams,
  type ContactApiResponse,
  type ContactFieldErrors,
  type ContactFieldName,
} from '@/lib/contact';
import { cn } from '@/lib/utils';

type BannerState = {
  status: 'idle' | 'success' | 'error';
  feedback: string;
};

type FocusTarget = ContactFieldName | 'result';

interface ContactFormProps {
  initialStatus?: string;
  initialCode?: string;
}

export function ContactForm({ initialStatus, initialCode }: ContactFormProps) {
  const initialBanner = resolveContactBannerFromParams(
    initialStatus,
    initialCode,
    profile.email
  );

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // honeypot
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverBanner, setServerBanner] = useState<BannerState>(initialBanner);
  const [fieldErrors, setFieldErrors] = useState<ContactFieldErrors>({});
  const [pendingFocusTarget, setPendingFocusTarget] = useState<FocusTarget | null>(null);
  const [copied, setCopied] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const formRef = useRef<HTMLFormElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftRef = useRef({ name: '', email: '', message: '' });

  draftRef.current = { name, email, message };

  // Derive validation banner directly during render so fixing one field immediately updates guidance
  const validationBanner = getContactValidationBanner(fieldErrors);
  const displayStatus: 'idle' | 'submitting' | 'success' | 'error' = isSubmitting
    ? 'submitting'
    : validationBanner
      ? 'error'
      : serverBanner.status;
  const displayFeedback = validationBanner || serverBanner.feedback;

  useEffect(() => {
    setHydrated(true);
    if (initialStatus && typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      const hadContactParams =
        url.searchParams.has('status') ||
        url.searchParams.has('code') ||
        url.hash === '#contact-result';
      url.searchParams.delete('status');
      url.searchParams.delete('code');
      if (url.hash === '#contact-result') {
        url.hash = '';
      }
      if (hadContactParams) {
        window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
      }
    }
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, [initialStatus]);

  // Move focus AFTER React re-enables the <fieldset> so inputs are focusable
  useEffect(() => {
    if (isSubmitting || !pendingFocusTarget) return;
    if (pendingFocusTarget === 'result') {
      const active = document.activeElement;
      const userMovedElsewhere =
        active !== null &&
        active !== document.body &&
        Boolean(formRef.current) &&
        !formRef.current?.contains(active);
      if (!userMovedElsewhere) {
        resultRef.current?.focus();
      }
      setPendingFocusTarget(null);
      return;
    }

    const target =
      pendingFocusTarget === 'name'
        ? nameRef.current
        : pendingFocusTarget === 'email'
          ? emailRef.current
          : messageRef.current;
    target?.focus();
    setPendingFocusTarget(null);
  }, [isSubmitting, pendingFocusTarget]);

  function queueFirstInvalidFieldFocus(errors: ContactFieldErrors): boolean {
    if (errors.name) {
      setPendingFocusTarget('name');
      return true;
    }
    if (errors.email) {
      setPendingFocusTarget('email');
      return true;
    }
    if (errors.message) {
      setPendingFocusTarget('message');
      return true;
    }
    return false;
  }

  function clearErrorOnEdit(editedField: ContactFieldName) {
    if (serverBanner.status !== 'idle') {
      setServerBanner({ status: 'idle', feedback: '' });
    }
    if (fieldErrors[editedField]) {
      setFieldErrors((prev) => {
        if (!prev[editedField]) return prev;
        return { ...prev, [editedField]: undefined };
      });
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
    if (isSubmitting) return;

    const snapshot = { name, email, message, website };

    // Client-side validation using the exact same Zod contract as /api/contact
    const localValidation = contactSchema.safeParse(snapshot);
    if (!localValidation.success) {
      const errors = extractContactFieldErrors(localValidation.error);
      setFieldErrors(errors);
      setServerBanner({ status: 'idle', feedback: '' });
      queueFirstInvalidFieldFocus(errors);
      return;
    }

    setFieldErrors({});
    setServerBanner({ status: 'idle', feedback: '' });
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(snapshot),
      });

      let data: ContactApiResponse | null = null;
      try {
        data = (await res.json()) as ContactApiResponse;
      } catch {
        data = null;
      }

      if (!res.ok || !data || !data.ok) {
        const nextFieldErrors =
          data && !data.ok && data.fieldErrors ? data.fieldErrors : {};
        const hasFieldErrors = Boolean(
          nextFieldErrors.name || nextFieldErrors.email || nextFieldErrors.message
        );

        setFieldErrors(nextFieldErrors);
        setServerBanner(
          hasFieldErrors
            ? { status: 'idle', feedback: '' }
            : {
                status: 'error',
                feedback:
                  (data && !data.ok ? data.error : undefined) ??
                  `Could not send message right now. Please email me directly at ${profile.email}.`,
              }
        );

        if (!queueFirstInvalidFieldFocus(nextFieldErrors)) {
          setPendingFocusTarget('result');
        }
        return;
      }

      setServerBanner({
        status: 'success',
        feedback:
          data.message ??
          'Message sent! Thanks for reaching out — I usually reply within 1–2 business days.',
      });

      // Only clear draft if it still matches the submitted snapshot
      if (
        draftRef.current.name === snapshot.name &&
        draftRef.current.email === snapshot.email &&
        draftRef.current.message === snapshot.message
      ) {
        setName('');
        setEmail('');
        setMessage('');
        setWebsite('');
      }
    } catch {
      setServerBanner({
        status: 'error',
        feedback: `Network error while sending. Your draft is safe — please retry or email me directly at ${profile.email}.`,
      });
      setPendingFocusTarget('result');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Direct Email Card — Copy button is rendered only after hydration so no-JS has no dead controls */}
      <div className="flex flex-col justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent-glow)] text-[var(--accent-secondary)]">
            <Mail className="h-4 w-4" />
          </div>
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
              Direct Email
            </p>
            <a
              href={`mailto:${profile.email}`}
              className="select-all font-mono text-sm font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)]"
            >
              {profile.email}
            </a>
          </div>
        </div>

        {hydrated ? (
          <button
            type="button"
            onClick={handleCopyEmail}
            className="btn-tactile inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-primary)] px-4 py-2 font-mono text-xs text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                Copy Email
              </>
            )}
          </button>
        ) : (
          <a
            href={`mailto:${profile.email}`}
            className="btn-tactile inline-flex items-center justify-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-primary)] px-4 py-2 font-mono text-xs text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
          >
            <Mail className="h-3.5 w-3.5 text-[var(--text-muted)]" />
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
        className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/75 p-6 md:p-8"
      >
        {/* Top result anchor so no-JS 303 redirects to #contact-result land directly on feedback */}
        <div
          ref={resultRef}
          id="contact-result"
          tabIndex={-1}
          className={cn(
            'scroll-mt-24 focus:outline-none',
            displayStatus === 'success' || displayStatus === 'error' ? 'mb-5' : ''
          )}
        >
          {displayStatus === 'success' ? (
            <div
              role="status"
              aria-live="polite"
              className="flex items-start gap-2.5 rounded-[var(--radius-sm)] border border-[var(--border-accent)] bg-[var(--accent-glow)]/50 p-4 font-mono text-xs text-[var(--text-primary)]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-secondary)]" />
              <span>{displayFeedback}</span>
            </div>
          ) : null}

          {displayStatus === 'error' ? (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-[var(--radius-sm)] border border-[var(--border-danger)] bg-[var(--bg-danger)] p-4 font-mono text-xs text-[var(--text-danger)]"
            >
              <div className="flex min-w-0 items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="min-w-0 break-words leading-relaxed">{displayFeedback}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 pl-6">
                <a
                  href={`mailto:${profile.email}`}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-danger)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)]"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Email Directly
                </a>
                {hydrated ? (
                  <button
                    type="button"
                    onClick={handleCopyEmail}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-danger)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)]"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copied ? 'Copied!' : 'Copy Email'}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        <fieldset disabled={isSubmitting} className="space-y-5 disabled:opacity-80">
          {/* Honeypot hidden field */}
          <input
            type="text"
            name="website"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            className="hidden"
            aria-hidden="true"
          />

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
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
                onChange={(e) => {
                  setName(e.target.value);
                  clearErrorOnEdit('name');
                }}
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
                <p
                  id="contact-name-error"
                  className="font-mono text-xs text-[var(--text-danger)]"
                >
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
                onChange={(e) => {
                  setEmail(e.target.value);
                  clearErrorOnEdit('email');
                }}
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
                <p
                  id="contact-email-error"
                  className="font-mono text-xs text-[var(--text-danger)]"
                >
                  {fieldErrors.email}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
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
              onChange={(e) => {
                setMessage(e.target.value);
                clearErrorOnEdit('message');
              }}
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
              <p
                id="contact-message-error"
                className="font-mono text-xs text-[var(--text-danger)]"
              >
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
              className="btn-tactile inline-flex cursor-pointer items-center gap-2 rounded-full bg-[var(--accent-primary)] px-6 py-3 font-mono text-xs font-bold uppercase tracking-wider text-[var(--accent-primary-fg)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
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
