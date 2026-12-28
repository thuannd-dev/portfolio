'use client';

import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight, ArrowUpRight, Github } from 'lucide-react';
import { TiltFrame } from '@/components/ui/tilt-frame';
import { UrlSearchSync } from '@/components/ui/url-search-sync';
import { useMotionPreference } from '@/hooks/use-motion-preference';
import type { ProjectFrontmatter } from '@/lib/mdx';
import { PROJECT_DISCIPLINES, type ProjectDiscipline } from '@/lib/project-disciplines';
import { cn } from '@/lib/utils';

const CATEGORIES = ['All', ...PROJECT_DISCIPLINES] as const;
type CategoryFilter = (typeof CATEGORIES)[number];

function normalizeCategory(raw: string | null): CategoryFilter {
  if (raw && (CATEGORIES as readonly string[]).includes(raw)) {
    return raw as CategoryFilter;
  }
  return 'All';
}

function matchesFilter(project: ProjectFrontmatter, category: CategoryFilter): boolean {
  if (category === 'All') return true;
  return project.disciplines.includes(category as ProjectDiscipline);
}

export function ProjectsArchive({ projects }: { projects: ProjectFrontmatter[] }) {
  const [selected, setSelected] = useState<CategoryFilter>('All');
  const [hasFiltered, setHasFiltered] = useState(false);
  const prefersReducedMotion = useMotionPreference();

  const syncFromUrl = useCallback(() => {
    const raw = new URLSearchParams(window.location.search).get('category');
    setSelected(normalizeCategory(raw));
  }, []);

  useEffect(() => {
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, [syncFromUrl]);

  function handleSelectCategory(category: CategoryFilter) {
    setHasFiltered(true);
    setSelected(category);

    const url = new URL(window.location.href);
    if (category === 'All') {
      url.searchParams.delete('category');
    } else {
      url.searchParams.set('category', category);
    }
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }

  const filtered = projects.filter((project) => matchesFilter(project, selected));

  return (
    <div className="space-y-10">
      <UrlSearchSync onSearchChange={syncFromUrl} />
      {/* Discipline Filter */}
      <div
        role="group"
        aria-label="Filter projects by engineering focus"
        className="inline-flex flex-wrap gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 sm:rounded-full"
      >
        {CATEGORIES.map((category) => {
          const active = selected === category;
          const count = projects.filter((p) => matchesFilter(p, category)).length;
          return (
            <button
              key={category}
              type="button"
              aria-pressed={active}
              onClick={() => handleSelectCategory(category)}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 font-mono text-xs transition-colors',
                active
                  ? 'bg-[var(--accent-primary)] font-semibold text-[var(--accent-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              <span>{category}</span>
              <span
                className={cn(
                  'text-[10px]',
                  active ? 'opacity-80' : 'text-[var(--text-muted)]'
                )}
              >
                ({count})
              </span>
            </button>
          );
        })}
      </div>

      {/* Responsive Archive Grid */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:gap-10">
        {filtered.map((project, idx) => (
          <motion.article
            key={project.slug}
            initial={hasFiltered && !prefersReducedMotion ? { opacity: 0, y: 10 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: idx * 0.03 }}
            className="flex flex-col rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/65 p-5 transition-colors hover:border-[var(--border-accent)] sm:p-6"
          >
            <Link href={`/projects/${project.slug}`} className="block rounded-[var(--radius-lg)]">
              <TiltFrame chromeLabel={project.previewLabel} badge={project.year}>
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

            <div className="mt-5 flex flex-1 flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-[var(--text-muted)]">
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

              <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">{project.role}</p>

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

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                <Link
                  href={`/projects/${project.slug}`}
                  className="group inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]"
                >
                  Case Study
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                </Link>

                <div className="flex items-center gap-3 font-mono text-xs text-[var(--text-secondary)]">
                  {project.githubUrl ? (
                    <a
                      href={project.githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:text-[var(--accent-primary)]"
                    >
                      <Github className="h-3.5 w-3.5" />
                      Code
                    </a>
                  ) : null}
                  {project.liveUrl ? (
                    <a
                      href={project.liveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:text-[var(--accent-primary)]"
                    >
                      Live Demo
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  ) : null}
                </div>
              </div>
            </div>
          </motion.article>
        ))}
      </div>
    </div>
  );
}
