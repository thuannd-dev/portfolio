'use client';

import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight, ArrowUpRight, Github } from 'lucide-react';
import { NotchedDivider } from '@/components/ui/notched-divider';
import { TiltFrame } from '@/components/ui/tilt-frame';
import type { ProjectFrontmatter } from '@/lib/mdx';
import { cn } from '@/lib/utils';

interface FeaturedProjectsSectionProps {
  projects: ProjectFrontmatter[];
}

export function FeaturedProjectsSection({ projects }: FeaturedProjectsSectionProps) {
  return (
    <section
      id="projects"
      aria-labelledby="projects-heading"
      className="mx-auto max-w-[var(--container-max)] px-6 py-24 md:px-12 md:py-32"
    >
      <div className="mb-16 flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
        <div className="space-y-4">
          <NotchedDivider index="01" label="Selected Work" />
          <h2
            id="projects-heading"
            className="font-display text-3xl font-bold text-[var(--text-primary)] sm:text-4xl md:text-5xl"
          >
            Systems & Products I’ve Built
          </h2>
        </div>

        <Link
          href="/projects"
          className="group inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-primary)]"
        >
          View full archive
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
        </Link>
      </div>

      <div className="space-y-24 md:space-y-32">
        {projects.map((project, idx) => {
          const isAlternate = idx % 2 === 1;
          const indexText = `0${idx + 1}`;

          return (
            <motion.article
              key={project.slug}
              initial={{ opacity: 0, y: 28 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-80px' }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
              className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12"
            >
              {/* 2.5D Interactive Preview Column */}
              <div
                className={cn(
                  'lg:col-span-7',
                  isAlternate ? 'lg:order-1' : 'lg:order-2'
                )}
              >
                <Link
                  href={`/projects/${project.slug}`}
                  aria-label={`Read ${project.title} case study`}
                  className="block focus-visible:outline-none"
                >
                  <TiltFrame
                    chromeLabel={`${project.slug}.app`}
                    badge={project.highlightMetric}
                  >
                    <div className="relative aspect-video w-full overflow-hidden">
                      <Image
                        src={project.coverImage}
                        alt={project.coverAlt}
                        fill
                        sizes="(max-width: 1024px) 100vw, 58vw"
                        className="object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                        priority={idx === 0}
                      />
                    </div>
                  </TiltFrame>
                </Link>
              </div>

              {/* Project Details Column */}
              <div
                className={cn(
                  'flex flex-col lg:col-span-5',
                  isAlternate ? 'lg:order-2' : 'lg:order-1'
                )}
              >
                <div className="mb-3 flex items-center gap-3 font-mono text-xs text-[var(--text-muted)]">
                  <span className="font-bold text-[var(--accent-primary)]">{indexText}</span>
                  <span>/</span>
                  <span>{project.category}</span>
                  <span>·</span>
                  <span>{project.year}</span>
                </div>

                <h3 className="font-display text-3xl font-bold text-[var(--text-primary)] sm:text-4xl">
                  <Link
                    href={`/projects/${project.slug}`}
                    className="transition-colors hover:text-[var(--accent-primary)]"
                  >
                    {project.title}
                  </Link>
                </h3>

                {project.highlightMetric && (
                  <div className="mt-3">
                    <span className="inline-flex items-center rounded-md bg-[var(--accent-glow)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--accent-secondary)] ring-1 ring-inset ring-[var(--border-accent)]">
                      {project.highlightMetric}
                    </span>
                  </div>
                )}

                <p className="mt-4 text-base leading-relaxed text-[var(--text-secondary)]">
                  {project.summary}
                </p>

                {/* Tech Stack Pills */}
                <ul
                  aria-label="Technologies used"
                  className="mt-5 flex flex-wrap gap-2"
                >
                  {project.techStack.slice(0, 6).map((tech) => (
                    <li
                      key={tech}
                      className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-[11px] text-[var(--text-secondary)]"
                    >
                      {tech}
                    </li>
                  ))}
                </ul>

                {/* Primary Actions: Case Study + GitHub + Live Demo */}
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <Link
                    href={`/projects/${project.slug}`}
                    className="btn-tactile group inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-[var(--accent-primary-fg)]"
                  >
                    Read Case Study
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                  </Link>

                  {project.githubUrl && (
                    <a
                      href={project.githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2.5 font-mono text-xs text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
                    >
                      <Github className="h-3.5 w-3.5" />
                      GitHub
                    </a>
                  )}

                  {project.liveUrl && (
                    <a
                      href={project.liveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-2 font-mono text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-primary)]"
                    >
                      Demo
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            </motion.article>
          );
        })}
      </div>
    </section>
  );
}
