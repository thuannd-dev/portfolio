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
  resolveContactBannerFromParams,
  type ContactApiResponse,
  type ContactFieldErrors,
  type ContactFieldName,
} from '@/lib/contact';
import { cn } from '@/lib/utils';

type SubmitState = 'idle' | 'submitting' | 'success' | 'error';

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
  const [status, setStatus] = useState<SubmitState>(initialBanner.status);
  const [feedback, setFeedback] = useState(initialBanner.feedback);
  const [fieldErrors, setFieldErrors] = useState<ContactFieldErrors>({});
  const [pendingFocusField, setPendingFocusField] = useState<ContactFieldName | null>(null);
  const [copied, setCopied] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftRef = useRef({ name: '', email: '', message: '' });

  draftRef.current = { name, email, message };
  const isSubmitting = status === 'submitting';

  useEffect(() => {
    setHydrated(true);
    if (initialStatus && typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState(null, '', window.location.pathname);
    }
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, [initialStatus]);

  // Focus the first invalid input AFTER React re-enables the <fieldset>
  useEffect(() => {
    if (isSubmitting || !pendingFocusField) return;
    const target =
      pendingFocusField === 'name'
        ? nameRef.current
        : pendingFocusField === 'email'
          ? emailRef.current
          : messageRef.current;
    target?.focus();
    setPendingFocusField(null);
  }, [isSubmitting, pendingFocusField]);

  function queueFirstInvalidFieldFocus(errors: ContactFieldErrors) {
    if (errors.name) {
      setPendingFocusField('name');
    } else if (errors.email) {
      setPendingFocusField('email');
    } else if (errors.message) {
      setPendingFocusField('message');
    }
  }

  function clearStaleBannerOnEdit(editedField: ContactFieldName) {
    if (status === 'success') {
      setStatus('idle');
      setFeedback('');
      return;
    }

    if (fieldErrors[editedField]) {
      setFieldErrors((prev) => {
        const next = { ...prev, [editedField]: undefined };
        if (!next.name && !next.email && !next.message && status === 'error') {
          setStatus('idle');
          setFeedback('');
        }
        return next;
      });
    } else if (status === 'error' && !fieldErrors.name && !fieldErrors.email && !fieldErrors.message) {
      setStatus('idle');
      setFeedback('');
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
      setStatus('error');
      setFeedback(
        localValidation.error.issues[0]?.message ??
          'Please fix the highlighted fields before sending.'
      );
      queueFirstInvalidFieldFocus(errors);
      return;
    }

    setFieldErrors({});
    setStatus('submitting');
    setFeedback('');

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
        setFieldErrors(nextFieldErrors);
        setStatus('error');
        setFeedback(
          (data && !data.ok ? data.error : undefined) ??
            `Could not send message right now. Please email me directly at ${profile.email}.`
        );
        queueFirstInvalidFieldFocus(nextFieldErrors);
        return;
      }

      setStatus('success');
      setFeedback(
        data.message ??
          'Message sent! Thanks for reaching out — I usually reply within 1–2 business days.'
      );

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
      setStatus('error');
      setFeedback(
        `Network error while sending. Your draft is safe — please retry or email me directly at ${profile.email}.`
      );
    }
  }

  return (
    <div className="space-y-8">
      {/* Direct 1-Click Copy Email Card */}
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
              className="font-mono text-sm font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)]"
            >
              {profile.email}
            </a>
          </div>
        </div>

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
      </div>

      {/* Contact Form — progressive enhancement POST prevents GET query-string PII leaks when JS is off */}
      <form
        method="post"
        action="/api/contact"
        onSubmit={handleSubmit}
        aria-busy={isSubmitting}
        noValidate={hydrated}
        className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/75 p-6 md:p-8"
      >
        {/* Top result anchor so no-JS 303 redirects to #contact-result land directly on feedback */}
        <div
          id="contact-result"
          tabIndex={-1}
          className={cn(
            'scroll-mt-24 focus:outline-none',
            status === 'success' || status === 'error' ? 'mb-5' : ''
          )}
        >
          {status === 'success' ? (
            <div
              role="status"
              aria-live="polite"
              className="flex items-start gap-2.5 rounded-[var(--radius-sm)] border border-[var(--border-accent)] bg-[var(--accent-glow)]/50 p-4 font-mono text-xs text-[var(--text-primary)]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-secondary)]" />
              <span>{feedback}</span>
            </div>
          ) : null}

          {status === 'error' ? (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-[var(--radius-sm)] border border-red-500/40 bg-red-500/10 p-4 font-mono text-xs text-red-500"
            >
              <div className="flex min-w-0 items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="min-w-0 break-words leading-relaxed">{feedback}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 pl-6">
                <a
                  href={`mailto:${profile.email}`}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-red-500/40 bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-[11px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)]"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Email Directly
                </a>
                <button
                  type="button"
                  onClick={handleCopyEmail}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-red-500/40 bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-[11px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)]"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copied ? 'Copied!' : 'Copy Email'}
                </button>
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
                  clearStaleBannerOnEdit('name');
                }}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={fieldErrors.name ? 'contact-name-error' : undefined}
                placeholder="Jane Doe / Recruiting Team"
                className={cn(
                  'w-full rounded-[var(--radius-sm)] border bg-[var(--bg-primary)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none disabled:cursor-not-allowed',
                  fieldErrors.name
                    ? 'border-red-500/70 focus:border-red-500'
                    : 'border-[var(--border-strong)] focus:border-[var(--accent-primary)]'
                )}
              />
              {fieldErrors.name ? (
                <p
                  id="contact-name-error"
                  className="font-mono text-[11px] text-red-500"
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
                  clearStaleBannerOnEdit('email');
                }}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'contact-email-error' : undefined}
                placeholder="jane@company.com"
                className={cn(
                  'w-full rounded-[var(--radius-sm)] border bg-[var(--bg-primary)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none disabled:cursor-not-allowed',
                  fieldErrors.email
                    ? 'border-red-500/70 focus:border-red-500'
                    : 'border-[var(--border-strong)] focus:border-[var(--accent-primary)]'
                )}
              />
              {fieldErrors.email ? (
                <p
                  id="contact-email-error"
                  className="font-mono text-[11px] text-red-500"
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
                clearStaleBannerOnEdit('message');
              }}
              aria-invalid={Boolean(fieldErrors.message)}
              aria-describedby={fieldErrors.message ? 'contact-message-error' : undefined}
              placeholder="Tell me about the role, team, or technical problem you're working on..."
              className={cn(
                'w-full resize-y rounded-[var(--radius-sm)] border bg-[var(--bg-primary)] px-4 py-3 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none disabled:cursor-not-allowed',
                fieldErrors.message
                  ? 'border-red-500/70 focus:border-red-500'
                  : 'border-[var(--border-strong)] focus:border-[var(--accent-primary)]'
              )}
            />
            {fieldErrors.message ? (
              <p
                id="contact-message-error"
                className="font-mono text-[11px] text-red-500"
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
