'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowUpRight, Award, BadgeCheck, Briefcase, GraduationCap } from 'lucide-react';
import { NotchedDivider } from '@/components/ui/notched-divider';
import { certifications, timelineEntries, type TimelineEntry } from '@/data/experience';
import { cn } from '@/lib/utils';

type FilterType = 'all' | TimelineEntry['type'];

const FILTERS: { value: FilterType; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'experience', label: 'Experience' },
  { value: 'education', label: 'Education' },
  { value: 'award', label: 'Awards' },
];

export function ExperienceSection() {
  const [filter, setFilter] = useState<FilterType>('all');

  const filtered =
    filter === 'all'
      ? timelineEntries
      : timelineEntries.filter((entry) => entry.type === filter);

  return (
    <section
      id="experience"
      aria-labelledby="experience-heading"
      className="mx-auto max-w-[var(--container-max)] px-6 py-24 md:px-12 md:py-32"
    >
      <div className="mb-14 flex flex-col justify-between gap-6 md:flex-row md:items-end">
        <div className="space-y-4">
          <NotchedDivider index="03" label="Background" />
          <h2
            id="experience-heading"
            className="font-display text-3xl font-bold text-[var(--text-primary)] sm:text-4xl md:text-5xl"
          >
            Experience & Education
          </h2>
        </div>

        {/* Filter Pills */}
        <div
          role="tablist"
          aria-label="Filter timeline entries"
          className="inline-flex flex-wrap gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
        >
          {FILTERS.map((item) => {
            const active = filter === item.value;
            return (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(item.value)}
                className={cn(
                  'rounded-full px-3.5 py-1.5 font-mono text-xs transition-colors cursor-pointer',
                  active
                    ? 'bg-[var(--accent-primary)] font-semibold text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Vertical Technical Timeline */}
      <div className="relative space-y-8 before:absolute before:left-[15px] before:top-3 before:bottom-3 before:w-px before:bg-[var(--border-strong)] md:before:left-[21px]">
        {filtered.map((entry, idx) => {
          const TypeIcon =
            entry.type === 'experience'
              ? Briefcase
              : entry.type === 'education'
                ? GraduationCap
                : Award;

          return (
            <motion.div
              key={entry.id}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.42, delay: idx * 0.06, ease: [0.22, 1, 0.36, 1] }}
              className="relative pl-12 md:pl-16"
            >
              {/* Node Marker */}
              <div
                aria-hidden="true"
                className={cn(
                  'absolute left-0 top-1.5 flex h-8 w-8 items-center justify-center rounded-full border md:h-11 md:w-11',
                  entry.current
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--accent-secondary)]'
                )}
              >
                <TypeIcon className="h-4 w-4" />
              </div>

              {/* Card Body */}
              <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-6 transition-colors duration-200 hover:border-[var(--border-accent)] md:p-8">
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--accent-secondary)]">
                      {entry.period}
                    </span>
                    <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                      {entry.type}
                    </span>
                  </div>
                  <span className="font-mono text-xs text-[var(--text-muted)]">
                    {entry.location}
                  </span>
                </div>

                <h3 className="mt-3 font-display text-xl font-bold text-[var(--text-primary)] sm:text-2xl">
                  {entry.role}
                </h3>
                <p className="font-mono text-sm text-[var(--text-secondary)]">
                  {entry.organization}
                </p>

                <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
                  {entry.summary}
                </p>

                <ul className="mt-4 space-y-2.5">
                  {entry.highlights.map((point) => (
                    <li
                      key={point}
                      className="flex items-start gap-3 text-sm leading-relaxed text-[var(--text-secondary)]"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-primary)]"
                      />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-5 flex flex-wrap gap-2">
                  {entry.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md bg-[var(--bg-primary)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-muted)] ring-1 ring-inset ring-[var(--border-subtle)]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Certifications Strip */}
      <div className="mt-16 border-t border-[var(--border-subtle)] pt-12">
        <div className="mb-6 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.18em] text-[var(--text-muted)]">
          <BadgeCheck className="h-4 w-4 text-[var(--accent-secondary)]" />
          {'// Certifications & Language'}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {certifications.map((cert) => (
            <div
              key={cert.id}
              className="flex flex-col justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-5 transition-colors hover:border-[var(--border-accent)]"
            >
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--accent-secondary)]">
                  {cert.issuer}
                </p>
                <h3 className="mt-1.5 font-display text-lg font-bold text-[var(--text-primary)]">
                  {cert.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {cert.detail}
                </p>
              </div>

              {cert.href && (
                <a
                  href={cert.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex items-center gap-1 font-mono text-xs text-[var(--accent-primary)] hover:underline"
                >
                  View Certificate
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
