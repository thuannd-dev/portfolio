'use client';

import { motion } from 'framer-motion';
import { NotchedDivider } from '@/components/ui/notched-divider';
import { skillGroups } from '@/data/skills';

export function SkillsSection() {
  return (
    <section
      id="skills"
      aria-labelledby="skills-heading"
      className="border-y border-[var(--border-subtle)] bg-[var(--bg-surface)]/35"
    >
      <div className="mx-auto max-w-[var(--container-max)] px-6 py-24 md:px-12 md:py-28">
        <div className="mb-14 space-y-4">
          <NotchedDivider index="02" label="Technical Stack" />
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <h2
              id="skills-heading"
              className="font-display text-3xl font-bold text-[var(--text-primary)] sm:text-4xl md:text-5xl"
            >
              What I Engineer With
            </h2>
            <p className="max-w-md font-mono text-xs leading-relaxed text-[var(--text-muted)]">
              {'// Focused on strongly-typed backends, resilient data layers, and fast React interfaces.'}
            </p>
          </div>
        </div>

        <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
          {skillGroups.map((group, idx) => (
            <motion.div
              key={group.index}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{ duration: 0.42, delay: idx * 0.06, ease: [0.22, 1, 0.36, 1] }}
              className="group relative grid grid-cols-1 gap-6 px-3 py-8 transition-colors duration-250 hover:bg-[var(--bg-surface-hover)]/75 md:grid-cols-12 md:items-center md:px-6"
            >
              {/* Left accent rail on hover */}
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 w-[3px] origin-top scale-y-0 bg-[var(--accent-primary)] transition-transform duration-250 group-hover:scale-y-100"
              />

              <div className="flex items-start gap-5 md:col-span-5">
                <span className="font-mono text-xl font-bold text-[var(--text-muted)] transition-colors group-hover:text-[var(--accent-primary)]">
                  {group.index}
                </span>
                <div>
                  <h3 className="font-display text-xl font-bold text-[var(--text-primary)] sm:text-2xl">
                    {group.category}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {group.summary}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 md:col-span-7 md:justify-end">
                {group.items.map((item) => (
                  <span
                    key={item}
                    className="rounded-full border border-[var(--border-strong)] bg-[var(--bg-primary)] px-3.5 py-1.5 font-mono text-xs text-[var(--text-primary)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--accent-primary)] hover:bg-[var(--accent-highlight-bg)] hover:text-[var(--accent-highlight-fg)]"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
