'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight, ArrowUpRight, Github } from 'lucide-react';
import { TiltFrame } from '@/components/ui/tilt-frame';
import type { ProjectFrontmatter } from '@/lib/mdx';
import { cn } from '@/lib/utils';

const CATEGORIES = ['All', 'AI & GraphRAG', 'Full-Stack', 'Backend'] as const;
type CategoryFilter = (typeof CATEGORIES)[number];

export function ProjectsArchive({ projects }: { projects: ProjectFrontmatter[] }) {
  const [selected, setSelected] = useState<CategoryFilter>('All');

  const filtered =
    selected === 'All'
      ? projects
      : projects.filter((p) => p.category.toLowerCase().includes(selected.toLowerCase()));

  return (
    <div className="space-y-12">
      {/* Category Filter */}
      <div
        role="tablist"
        aria-label="Filter projects by discipline"
        className="inline-flex flex-wrap gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
      >
        {CATEGORIES.map((category) => {
          const active = selected === category;
          return (
            <button
              key={category}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelected(category)}
              className={cn(
                'rounded-full px-4 py-1.5 font-mono text-xs transition-colors cursor-pointer',
                active
                  ? 'bg-[var(--accent-primary)] font-semibold text-[var(--accent-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              {category}
            </button>
          );
        })}
      </div>

      {/* Responsive Archive Grid */}
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
        {filtered.map((project, idx) => (
          <motion.article
            key={project.slug}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: idx * 0.05 }}
            className="flex flex-col rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/65 p-5 transition-colors hover:border-[var(--border-accent)] sm:p-6"
          >
            <Link href={`/projects/${project.slug}`} className="block">
              <TiltFrame chromeLabel={`${project.slug}.app`} badge={project.year}>
                <div className="relative aspect-video w-full overflow-hidden">
                  <Image
                    src={project.coverImage}
                    alt={project.coverAlt}
                    fill
                    sizes="(max-width: 1024px) 100vw, 45vw"
                    className="object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                </div>
              </TiltFrame>
            </Link>

            <div className="mt-6 flex flex-1 flex-col">
              <div className="flex items-center justify-between font-mono text-xs text-[var(--text-muted)]">
                <span>{project.category}</span>
                <span className="text-[var(--accent-secondary)]">{project.highlightMetric}</span>
              </div>

              <h2 className="mt-2 font-display text-2xl font-bold text-[var(--text-primary)]">
                <Link
                  href={`/projects/${project.slug}`}
                  className="transition-colors hover:text-[var(--accent-primary)]"
                >
                  {project.title}
                </Link>
              </h2>

              <p className="mt-2.5 flex-1 text-sm leading-relaxed text-[var(--text-secondary)]">
                {project.summary}
              </p>

              <div className="mt-4 flex flex-wrap gap-1.5">
                {project.techStack.slice(0, 5).map((tech) => (
                  <span
                    key={tech}
                    className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]"
                  >
                    {tech}
                  </span>
                ))}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                <Link
                  href={`/projects/${project.slug}`}
                  className="group inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]"
                >
                  Case Study
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                </Link>

                <div className="flex items-center gap-3 font-mono text-xs text-[var(--text-secondary)]">
                  {project.githubUrl && (
                    <a
                      href={project.githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:text-[var(--accent-primary)]"
                    >
                      <Github className="h-3.5 w-3.5" />
                      Code
                    </a>
                  )}
                  {project.liveUrl && (
                    <a
                      href={project.liveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:text-[var(--accent-primary)]"
                    >
                      Demo
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          </motion.article>
        ))}
      </div>
    </div>
  );
}
