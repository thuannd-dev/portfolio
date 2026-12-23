'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight, Check, Copy, FileText, Terminal } from 'lucide-react';
import { DecoderText } from '@/components/ui/decoder-text';
import { NotchedDivider } from '@/components/ui/notched-divider';
import { profile } from '@/data/profile';

export function AboutSection() {
  const [copied, setCopied] = useState(false);

  async function handleCopyEmail() {
    try {
      await navigator.clipboard.writeText(profile.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback: open mail client if clipboard unavailable
      window.location.href = `mailto:${profile.email}`;
    }
  }

  return (
    <section
      id="about"
      aria-labelledby="about-heading"
      className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/30"
    >
      <div className="mx-auto max-w-[var(--container-max)] px-6 py-24 md:px-12 md:py-32">
        <NotchedDivider index="04" label="About & Contact" className="mb-14" />

        <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12 lg:gap-16">
          {/* Narrative Column */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-6 lg:col-span-7"
          >
            <h2
              id="about-heading"
              className="font-display text-3xl font-bold text-[var(--text-primary)] sm:text-4xl md:text-5xl"
            >
              <DecoderText text={profile.about.headline} />
            </h2>

            <div className="space-y-4 text-base leading-relaxed text-[var(--text-secondary)]">
              {profile.about.paragraphs.map((para) => (
                <p key={para}>{para}</p>
              ))}
            </div>

            {/* Currently Exploring Box */}
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <div className="mb-3 flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--accent-secondary)]">
                <Terminal className="h-3.5 w-3.5" />
                Currently Exploring
              </div>
              <div className="flex flex-wrap gap-2">
                {profile.about.currentlyExploring.map((topic) => (
                  <span
                    key={topic}
                    className="rounded-md bg-[var(--bg-primary)] px-3 py-1 font-mono text-xs text-[var(--text-primary)] ring-1 ring-inset ring-[var(--border-subtle)]"
                  >
                    {topic}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                href="/uses"
                className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--text-primary)] underline decoration-[var(--accent-primary)] decoration-2 underline-offset-4 transition-colors hover:text-[var(--accent-primary)]"
              >
                Explore my tools & setup (/uses)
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
          </motion.div>

          {/* Editorial Portrait Column */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.55, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-5"
          >
            <div className="relative overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-card)]">
              <div className="relative aspect-[3/4] w-full overflow-hidden rounded-[calc(var(--radius-lg)-6px)] bg-[#141813] ring-1 ring-inset ring-white/10">
                <Image
                  src={profile.about.portraitUrl}
                  alt={profile.about.portraitAlt}
                  fill
                  sizes="(max-width: 1024px) 100vw, 40vw"
                  className="object-cover object-center"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent"
                />
              </div>
              <div className="mt-3 flex items-center justify-between px-1 font-mono text-[11px] text-[var(--text-muted)]">
                <span>{'// ' + profile.vietnameseName}</span>
                <span className="text-[var(--accent-secondary)]">{profile.timezone}</span>
              </div>
            </div>
          </motion.div>
        </div>

        {/* High-Contrast Contact CTA Banner */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-60px' }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="mt-20 rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-8 md:p-12"
        >
          <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-center">
            <div className="max-w-xl space-y-3">
              <span className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--accent-secondary)]">
                {'// Available for Full-Time SWE Roles (.NET / Python / AI)'}
              </span>
              <h3 className="font-display text-3xl font-bold text-[var(--text-primary)] sm:text-4xl">
                Hiring an AI & Full-Stack Software Engineer? Let’s talk.
              </h3>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
                I respond quickly to engineering team inquiries, technical interviews, and
                collaboration opportunities.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/contact"
                className="btn-tactile group inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-6 py-3.5 font-mono text-xs font-bold uppercase tracking-wider text-[var(--accent-primary-fg)]"
              >
                Send a Message
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>

              <button
                type="button"
                onClick={handleCopyEmail}
                className="btn-tactile inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-3.5 font-mono text-xs text-[var(--text-primary)] hover:border-[var(--accent-primary)] cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-[var(--accent-secondary)]" />
                    Copied Email!
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-[var(--text-muted)]" />
                    {profile.email}
                  </>
                )}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
