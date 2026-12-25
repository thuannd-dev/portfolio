'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowRight, FileText, Github, Linkedin, MapPin } from 'lucide-react';
import { DecoderText } from '@/components/ui/decoder-text';
import { profile } from '@/data/profile';

const HeroSphereCanvas = dynamic(
  () => import('@/components/three/hero-sphere-canvas').then((mod) => mod.HeroSphereCanvas),
  { ssr: false }
);

export function HeroSection() {
  const [disciplineIdx, setDisciplineIdx] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setDisciplineIdx((prev) => (prev + 1) % profile.disciplines.length);
    }, 3400);
    return () => clearInterval(interval);
  }, []);

  return (
    <section
      id="intro"
      className="relative flex min-h-[90vh] flex-col justify-between overflow-hidden border-b border-[var(--border-subtle)] bg-tech-dots"
    >
      {/* Lightweight Three.js GLSL WebGL backdrop */}
      <HeroSphereCanvas />

      {/* Readability gradient mask on left edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[var(--bg-primary)] via-[var(--bg-primary)]/75 to-transparent"
      />

      <div className="relative z-10 mx-auto flex w-full max-w-[var(--container-max)] flex-1 flex-col justify-center px-6 pb-16 pt-20 md:px-12 lg:pt-24">
        {/* Top Metadata & Availability Strip */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="mb-8 flex flex-wrap items-center gap-3"
        >
          {profile.availability.active && (
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)]/90 px-3.5 py-1.5 font-mono text-xs text-[var(--text-primary)] backdrop-blur-sm">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--accent-secondary)] opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--accent-secondary)]" />
              </span>
              {profile.availability.label}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--text-muted)]">
            <MapPin className="h-3.5 w-3.5" />
            {profile.location} · {profile.timezone}
          </span>
        </motion.div>

        {/* Eyebrow Name (Sample #4 wide tracking + DecoderText) */}
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4, delay: 0.08 }}
          className="mb-4 font-mono text-sm font-medium uppercase tracking-[0.28em] text-[var(--text-secondary)]"
        >
          <DecoderText text={profile.name.toUpperCase()} delay={120} />
        </motion.p>

        {/* Monumental Display Heading with Rotating Discipline */}
        <motion.h1
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
          className="max-w-4xl font-display text-5xl font-bold leading-[1.03] tracking-tight text-[var(--text-primary)] sm:text-6xl md:text-7xl lg:text-[5.25rem]"
        >
          <span className="flex items-center gap-4">
            <span>{profile.rolePrefix}</span>
            <span
              aria-hidden="true"
              className="hidden h-[2px] w-24 bg-[var(--border-strong)] sm:inline-block"
            />
          </span>

          <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="font-mono font-normal text-[var(--accent-primary)]">+</span>
            <span className="relative inline-flex min-h-[1.15em] items-center overflow-hidden">
              <AnimatePresence mode="wait">
                <motion.span
                  key={profile.disciplines[disciplineIdx]}
                  initial={{ y: '45%', opacity: 0 }}
                  animate={{ y: '0%', opacity: 1 }}
                  exit={{ y: '-45%', opacity: 0 }}
                  transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                  className="inline-block rounded-lg bg-[var(--accent-highlight-bg)] px-3.5 py-0.5 text-[var(--accent-highlight-fg)]"
                >
                  {profile.disciplines[disciplineIdx]}
                </motion.span>
              </AnimatePresence>
            </span>
          </span>
        </motion.h1>

        {/* Concise SWE Value Proposition */}
        <motion.p
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="mt-7 max-w-2xl text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg"
        >
          {profile.tagline}
        </motion.p>

        {/* Primary Action Row (Projects + CV + Contact) */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="mt-9 flex flex-wrap items-center gap-4"
        >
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
            Download CV
          </a>

          <Link
            href="/contact"
            className="inline-flex items-center gap-1.5 px-2 py-2 font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-primary)]"
          >
            Get in touch
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </motion.div>
      </div>

      {/* Subtle Scroll Cue + Quick Profile Verification Links */}
      <div className="relative z-10 mx-auto flex w-full max-w-[var(--container-max)] flex-wrap items-center justify-between gap-4 px-6 pb-8 md:px-12">
        <a
          href="#highlights"
          className="group inline-flex items-center gap-2.5 font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--text-muted)] transition-colors hover:text-[var(--accent-primary)]"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-strong)] transition-colors group-hover:border-[var(--accent-primary)]">
            <ArrowDown className="h-3.5 w-3.5 animate-bounce" />
          </span>
          Scroll to explore
        </a>

        <div className="flex items-center gap-4 font-mono text-xs text-[var(--text-muted)] lg:hidden">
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
