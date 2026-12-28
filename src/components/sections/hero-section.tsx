'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowRight, FileText, Github, Linkedin, MapPin } from 'lucide-react';
import { DecoderText } from '@/components/ui/decoder-text';
import { profile } from '@/data/profile';
import { useMotionPreference } from '@/hooks/use-motion-preference';

const HeroSphereCanvas = dynamic(
  () => import('@/components/three/hero-sphere-canvas').then((mod) => mod.HeroSphereCanvas),
  { ssr: false }
);

const disciplineLayout =
  'col-start-1 row-start-1 min-w-0 max-w-full whitespace-normal break-words px-2.5 compact:px-[3vw] py-0.5 sm:px-3.5';

export function HeroSection() {
  const [disciplineIdx, setDisciplineIdx] = useState(0);
  const prefersReducedMotion = useMotionPreference();

  useEffect(() => {
    if (prefersReducedMotion) {
      setDisciplineIdx(0);
      return;
    }

    const interval = setInterval(() => {
      setDisciplineIdx((prev) => (prev + 1) % profile.disciplines.length);
    }, 3400);
    return () => clearInterval(interval);
  }, [prefersReducedMotion]);

  return (
    <section
      id="intro"
      className="relative flex min-h-[80vh] flex-col justify-between overflow-hidden border-b border-[var(--border-subtle)] bg-tech-dots md:min-h-[90vh]"
    >
      {/* Lightweight Three.js GLSL WebGL backdrop — skipped entirely under prefers-reduced-motion */}
      {prefersReducedMotion ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 74% 48%, var(--accent-mint-glow) 0%, var(--accent-glow) 28%, transparent 70%)',
            }}
          />
        </div>
      ) : (
        <HeroSphereCanvas />
      )}

      {/* Readability gradient mask on left edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[var(--bg-primary)] via-[var(--bg-primary)]/75 to-transparent"
      />

      <div className="relative z-10 mx-auto flex w-full max-w-[var(--container-max)] flex-1 flex-col justify-center px-6 pb-10 pt-12 md:px-12 md:pb-16 md:pt-20 lg:pt-24">
        {/* Eyebrow Name (Vietnamese diacritics matching CV + DecoderText) */}
        <p className="mb-3.5 font-mono text-sm font-semibold uppercase tracking-[0.22em] text-[var(--text-secondary)] sm:mb-4 sm:text-[15px]">
          <DecoderText text={profile.vietnameseName.toLocaleUpperCase('vi-VN')} delay={120} />
        </p>

        {/* Monumental Display Heading with Rotating Discipline */}
        <h1 className="w-full font-display text-[clamp(1.32rem,6.3vw,4.75rem)] font-bold leading-[1.08] tracking-tight text-[var(--text-primary)]">
          <span className="flex items-center gap-4">
            <span>{profile.rolePrefix}</span>
            <span
              aria-hidden="true"
              className="hidden h-[2px] w-24 bg-[var(--border-strong)] sm:inline-block"
            />
          </span>

          <span className="mt-2.5 flex min-w-0 max-w-full flex-nowrap items-start gap-x-2 compact:gap-x-[2vw] sm:gap-x-3.5">
            <span
              aria-hidden="true"
              className="shrink-0 py-0.5 font-mono font-normal text-[var(--accent-primary)]"
            >
              +
            </span>
            <span className="relative inline-grid min-w-0 max-w-full grid-cols-1 items-start">
              {/* Invisible sizers reserve the exact tallest discipline height (0px CLS) using matching wrap rules */}
              {profile.disciplines.map((item) => (
                <span
                  key={`sizer-${item}`}
                  aria-hidden="true"
                  className={`${disciplineLayout} invisible pointer-events-none select-none`}
                >
                  {item}
                </span>
              ))}

              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={profile.disciplines[disciplineIdx]}
                  initial={prefersReducedMotion ? false : { y: '45%', opacity: 0 }}
                  animate={{ y: '0%', opacity: 1 }}
                  exit={prefersReducedMotion ? undefined : { y: '-45%', opacity: 0 }}
                  transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                  className={`${disciplineLayout} w-fit justify-self-start rounded-lg bg-[var(--accent-highlight-bg)] text-[var(--accent-highlight-fg)]`}
                >
                  {profile.disciplines[disciplineIdx]}
                </motion.span>
              </AnimatePresence>
            </span>
          </span>
        </h1>

        {/* Concise SWE Value Proposition */}
        <p className="mt-5 max-w-2xl text-base leading-relaxed text-[var(--text-secondary)] sm:mt-7 sm:text-lg">
          {profile.tagline}
        </p>

        {/* Primary Action Row (Projects + CV + Contact) */}
        <div className="mt-7 flex flex-wrap items-center gap-3.5 sm:mt-9 sm:gap-4">
          <Link
            href="#projects"
            className="btn-tactile group inline-flex items-center gap-2.5 rounded-full bg-[var(--accent-primary)] px-6 py-3.5 font-mono text-xs font-bold uppercase tracking-wider text-[var(--accent-primary-fg)]"
          >
            View Selected Work
            <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
          </Link>

          <a
            href={profile.resumeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-tactile inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)]/90 px-6 py-3.5 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)] backdrop-blur-sm hover:border-[var(--accent-primary)]"
          >
            <FileText className="h-4 w-4 text-[var(--accent-secondary)]" />
            View CV
          </a>

          <Link
            href="/contact"
            className="inline-flex items-center gap-1.5 px-2 py-2 font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-primary)]"
          >
            Get in touch
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Subtle Scroll Cue + Quick Profile Verification Links */}
      <div className="relative z-10 mx-auto flex w-full max-w-[var(--container-max)] flex-wrap items-center justify-between gap-4 px-6 pb-6 md:px-12 md:pb-8">
        <a
          href="#highlights"
          className="group inline-flex items-center gap-2.5 font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--text-muted)] transition-colors hover:text-[var(--accent-primary)]"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-strong)] transition-colors group-hover:border-[var(--accent-primary)]">
            <ArrowDown className="h-3.5 w-3.5 motion-safe:animate-bounce" />
          </span>
          Scroll to explore
        </a>

        <span className="hidden items-center gap-1.5 rounded-full bg-[var(--bg-primary)]/80 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-muted)] backdrop-blur-xs lg:inline-flex">
          <MapPin className="h-3.5 w-3.5" />
          {profile.location}
        </span>

        <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-[var(--text-muted)] lg:hidden">
          {profile.socials
            .filter((s) => s.icon === 'github' || s.icon === 'linkedin')
            .map((social) => {
              const Icon = social.icon === 'github' ? Github : Linkedin;
              return (
                <a
                  key={social.label}
                  href={social.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 transition-colors hover:text-[var(--accent-primary)]"
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{social.label}</span>
                </a>
              );
            })}
        </div>
      </div>
    </section>
  );
}
