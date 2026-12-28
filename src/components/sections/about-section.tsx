'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useInView } from 'framer-motion';
import { ArrowRight, Check, Copy, FileText, Mail, Terminal } from 'lucide-react';
import { DecoderText } from '@/components/ui/decoder-text';
import { NotchedDivider } from '@/components/ui/notched-divider';
import { EmailAddress } from '@/components/ui/email-address';
import { profile } from '@/data/profile';

const emailActionClass =
  'btn-tactile inline-flex min-w-0 max-w-full items-center gap-2 compact:gap-[2.5vw] rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 compact:px-[4.5vw] py-3 text-left font-mono text-xs text-[var(--text-primary)] hover:border-[var(--accent-primary)] sm:py-3.5';

export function AboutSection() {
  const [copied, setCopied] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const headingInView = useInView(headingRef, { once: true, amount: 0.4 });

  useEffect(() => {
    setHydrated(true);
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  async function handleCopyEmail() {
    try {
      await navigator.clipboard.writeText(profile.email);
      setCopied(true);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 2200);
    } catch {
      window.location.href = `mailto:${profile.email}`;
    }
  }

  return (
    <section
      id="about"
      aria-labelledby="about-heading"
      className="scroll-mt-20 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/30"
    >
      <div className="mx-auto max-w-[var(--container-max)] px-6 compact:px-[7.5vw] py-10 md:px-12 md:py-24">
        <NotchedDivider index="04" label="About & Contact" className="mb-8 md:mb-12" />

        <div className="grid grid-cols-1 items-start gap-7 @min-[64rem]/page:grid-cols-12 @min-[64rem]/page:gap-14">
          {/* Narrative Column */}
          <div className="space-y-4 @min-[64rem]/page:col-span-7">
            <h2
              ref={headingRef}
              id="about-heading"
              tabIndex={-1}
              className="font-display text-3xl font-bold text-[var(--text-primary)] focus:outline-none sm:text-4xl md:text-5xl"
            >
              <DecoderText text={profile.about.headline} start={headingInView} />
            </h2>

            <div className="space-y-3.5 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              {profile.about.paragraphs.map((para) => (
                <p key={para}>{para}</p>
              ))}
            </div>

            {/* Currently Exploring Box */}
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
              <div className="mb-2.5 flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--accent-secondary)]">
                <Terminal className="h-3.5 w-3.5" />
                Currently Exploring
              </div>
              <div className="flex flex-wrap gap-1.5 sm:gap-2">
                {profile.about.currentlyExploring.map((topic) => (
                  <span
                    key={topic}
                    className="rounded-md bg-[var(--bg-primary)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--border-subtle)] sm:px-3 sm:text-xs"
                  >
                    {topic}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <Link
                href="/uses"
                className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--text-primary)] underline decoration-[var(--accent-primary)] decoration-2 underline-offset-4 transition-colors hover:text-[var(--accent-primary)]"
              >
                Explore my tools &amp; setup (/uses)
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <a
                href={profile.resumeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-primary)]"
              >
                <FileText className="h-3.5 w-3.5" />
                View Resume PDF
              </a>
            </div>
          </div>

          {/* Editorial Portrait Column */}
          <div className="mx-auto w-full max-w-[300px] sm:max-w-[340px] @min-[64rem]/page:col-span-5 @min-[64rem]/page:max-w-none">
            <div className="relative overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2.5 shadow-[var(--shadow-card)] sm:p-3">
              <div className="relative aspect-[3/4] w-full overflow-hidden rounded-[calc(var(--radius-lg)-6px)] bg-[#141813] ring-1 ring-inset ring-white/10">
                <Image
                  src={profile.about.portraitUrl}
                  alt={profile.about.portraitAlt}
                  fill
                  sizes="(max-width: 1024px) 340px, 40vw"
                  className="object-cover object-center"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent"
                />
              </div>
              <div className="mt-2.5 flex items-center justify-between px-1 font-mono text-[11px] text-[var(--text-muted)]">
                <span>{profile.vietnameseName}</span>
                <span className="text-[var(--accent-secondary)]">{profile.timezone}</span>
              </div>
            </div>
          </div>
        </div>

        {/* High-Contrast Contact CTA Banner */}
        <div className="mt-9 rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-5 compact:px-[5vw] md:mt-16 md:p-10">
          <div className="flex flex-col justify-between gap-6 @min-[64rem]/page:flex-row @min-[64rem]/page:items-center">
            <div className="max-w-xl space-y-2.5">
              <span className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--accent-secondary)]">
                {profile.availability.active
                  ? `${profile.availability.label} (.NET / Python / AI)`
                  : 'Currently focused on ongoing engineering work'}
              </span>
              <h3 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-4xl">
                {profile.availability.active
                  ? 'Hiring an AI & Full-Stack Software Engineer? Let’s talk.'
                  : 'Interested in collaborating or discussing architecture? Let’s connect.'}
              </h3>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
                I respond quickly to engineering team inquiries, technical interviews, and
                collaboration opportunities.
              </p>
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <Link
                href="/contact"
                className="btn-tactile group inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-6 compact:px-[5vw] py-3 font-mono text-xs font-bold uppercase tracking-wider text-[var(--accent-primary-fg)] sm:py-3.5"
              >
                Send a Message
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>

              {hydrated ? (
                <button
                  type="button"
                  onClick={handleCopyEmail}
                  className={`${emailActionClass} cursor-pointer`}
                >
                  {copied ? (
                    <Check className="h-4 w-4 shrink-0 text-[var(--accent-secondary)]" />
                  ) : (
                    <Copy className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                  )}
                  <span className="grid min-w-0 items-center [overflow-wrap:anywhere]">
                    <span
                      className="col-start-1 row-start-1 aria-hidden:invisible"
                      aria-hidden={copied}
                    >
                      <EmailAddress />
                    </span>
                    {copied && <span className="col-start-1 row-start-1">Copied Email!</span>}
                  </span>
                </button>
              ) : (
                <a href={`mailto:${profile.email}`} className={emailActionClass}>
                  <Mail className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <EmailAddress />
                  </span>
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
