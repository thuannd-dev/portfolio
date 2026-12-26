'use client';

import { motion } from 'framer-motion';
import { NotchedDivider } from '@/components/ui/notched-divider';
import { skillGroups } from '@/data/skills';

export function SkillsSection() {
  return (
    <section
      id="skills"
      aria-labelledby="skills-heading"
      className="scroll-mt-20 border-y border-[var(--border-subtle)] bg-[var(--bg-surface)]/35"
    >
      <div className="mx-auto max-w-[var(--container-max)] px-6 py-14 md:px-12 md:py-24">
        <div className="mb-10 space-y-3 md:mb-12">
          <NotchedDivider index="03" label="Technical Stack" />
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
            <h2
              id="skills-heading"
              className="font-display text-3xl font-bold text-[var(--text-primary)] sm:text-4xl md:text-5xl"
            >
              What I Engineer With
            </h2>
            <p className="max-w-md font-mono text-xs leading-relaxed text-[var(--text-muted)]">
              Focused on strongly-typed backends, resilient data layers, and fast React interfaces.
            </p>
          </div>
        </div>

        <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
          {skillGroups.map((group, idx) => (
            <motion.div
              key={group.index}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.38, delay: idx * 0.05, ease: [0.22, 1, 0.36, 1] }}
              className="group relative grid grid-cols-1 gap-4 px-2 py-5 transition-colors duration-250 hover:bg-[var(--bg-surface-hover)]/75 md:grid-cols-12 md:items-center md:gap-6 md:px-6 md:py-7"
            >
              {/* Left accent rail on hover */}
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 w-[3px] origin-top scale-y-0 bg-[var(--accent-primary)] transition-transform duration-250 group-hover:scale-y-100"
              />

              <div className="flex items-start gap-4 md:col-span-5 md:gap-5">
                <span className="font-mono text-lg font-bold text-[var(--text-muted)] transition-colors group-hover:text-[var(--accent-primary)] sm:text-xl">
                  {group.index}
                </span>
                <div>
                  <h3 className="font-display text-lg font-bold text-[var(--text-primary)] sm:text-2xl">
                    {group.category}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
                    {group.summary}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 sm:gap-2 md:col-span-7 md:justify-end">
                {group.items.map((item) => (
                  <span
                    key={item}
                    className="rounded-full border border-[var(--border-strong)] bg-[var(--bg-primary)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-primary)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--accent-primary)] hover:bg-[var(--accent-highlight-bg)] hover:text-[var(--accent-highlight-fg)] sm:px-3 sm:py-1.5 sm:text-xs"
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
