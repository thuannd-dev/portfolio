'use client';

import { useState, type FormEvent } from 'react';
import { Check, CheckCircle2, Copy, Loader2, Mail, Send, AlertCircle } from 'lucide-react';
import { profile } from '@/data/profile';

type SubmitState = 'idle' | 'submitting' | 'success' | 'error';

export function ContactForm() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // honeypot
  const [status, setStatus] = useState<SubmitState>('idle');
  const [feedback, setFeedback] = useState('');
  const [copied, setCopied] = useState(false);

  async function handleCopyEmail() {
    try {
      await navigator.clipboard.writeText(profile.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.location.href = `mailto:${profile.email}`;
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatus('submitting');
    setFeedback('');

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, message, website }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        message?: string;
      };

      if (!res.ok || !data.ok) {
        setStatus('error');
        setFeedback(data.error ?? 'Could not send message. Please email me directly.');
        return;
      }

      setStatus('success');
      setFeedback(
        data.message ?? 'Message received! Thanks for reaching out — I will reply shortly.'
      );
      setName('');
      setEmail('');
      setMessage('');
    } catch {
      setStatus('error');
      setFeedback('Network error. Please copy my email below and reach out directly.');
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
          className="btn-tactile inline-flex items-center justify-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-primary)] px-4 py-2 font-mono text-xs text-[var(--text-primary)] hover:border-[var(--accent-primary)] cursor-pointer"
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

      {/* Contact Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/75 p-6 md:p-8"
        noValidate
      >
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
              id="contact-name"
              name="name"
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Jane Doe / Recruiting Team"
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-primary)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="contact-email"
              className="block font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)]"
            >
              Email Address
            </label>
            <input
              id="contact-email"
              name="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jane@company.com"
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-primary)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label
            htmlFor="contact-message"
            className="block font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)]"
          >
            Message
          </label>
          <textarea
            id="contact-message"
            name="message"
            required
            minLength={10}
            rows={5}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Tell me about the role, team, or technical problem you're working on..."
            className="w-full resize-y rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-primary)] px-4 py-3 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </div>

        {status === 'success' && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-[var(--radius-sm)] border border-[var(--border-accent)] bg-[var(--accent-glow)]/50 p-4 font-mono text-xs text-[var(--text-primary)]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-secondary)]" />
            <span>{feedback}</span>
          </div>
        )}

        {status === 'error' && (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-[var(--radius-sm)] border border-red-500/40 bg-red-500/10 p-4 font-mono text-xs text-red-500 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{feedback}</span>
            </div>
            <button
              type="button"
              onClick={handleCopyEmail}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 self-start rounded-full border border-red-500/40 bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-[11px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] sm:self-auto"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[var(--accent-secondary)]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied!' : 'Copy Email'}
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <p className="font-mono text-[11px] text-[var(--text-muted)]">
            Typical response time: within 24 hours
          </p>

          <button
            type="submit"
            disabled={status === 'submitting'}
            className="btn-tactile inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-6 py-3 font-mono text-xs font-bold uppercase tracking-wider text-[var(--accent-primary-fg)] disabled:opacity-60 cursor-pointer"
          >
            {status === 'submitting' ? (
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
      </form>
    </div>
  );
}
