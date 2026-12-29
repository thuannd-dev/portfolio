import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight, ArrowUpRight, Clock, Github } from 'lucide-react';
import { NotchedDivider } from '@/components/ui/notched-divider';
import { TiltFrame } from '@/components/ui/tilt-frame';
import { MobileToc, StickyToc } from '@/components/mdx/sticky-toc';
import { mdxComponents } from '@/components/mdx/mdx-components';
import { JsonLd } from '@/components/seo/json-ld';
import { compileMdxContent, getAllProjects, getProjectBySlug } from '@/lib/mdx';
import { buildPageMetadata, buildProjectJsonLd, DEFAULT_OG_IMAGE_PATH } from '@/lib/seo';
import { seoTitles } from '@/data/seo-titles';

interface ProjectPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return getAllProjects().map((project) => ({ slug: project.slug }));
}

export async function generateMetadata({ params }: ProjectPageProps): Promise<Metadata> {
  const { slug } = await params;
  const project = getProjectBySlug(slug);
  if (!project) return { title: 'Project Not Found' };

  const title = `${project.meta.title} — Case Study`;
  const useDefaultCover = project.meta.coverImage.endsWith('.svg');

  const path = `/projects/${slug}`;
  return buildPageMetadata({
    path,
    seoTitle: seoTitles[path],
    title,
    description: project.meta.seoDescription,
    type: 'article',
    imagePath: useDefaultCover ? DEFAULT_OG_IMAGE_PATH : project.meta.coverImage,
    imageAlt: useDefaultCover ? undefined : project.meta.coverAlt,
    modifiedTime: project.meta.updatedAt,
  });
}

export default async function ProjectDetailPage({ params }: ProjectPageProps) {
  const { slug } = await params;
  const project = getProjectBySlug(slug);

  if (!project) {
    notFound();
  }

  const { MDXContent, headings } = await compileMdxContent(project.content);
  const projectJsonLd = buildProjectJsonLd({
    slug,
    title: project.meta.title,
    summary: project.meta.seoDescription,
    coverImage: project.meta.coverImage,
    techStack: project.meta.techStack,
    updatedAt: project.meta.updatedAt,
  });
  const allProjects = getAllProjects();
  const currentIdx = allProjects.findIndex((p) => p.slug === slug);
  const nextProject = allProjects[(currentIdx + 1) % allProjects.length];

  return (
    <article className="mx-auto max-w-[var(--container-max)] px-6 py-16 md:px-12 md:py-24">
      <JsonLd data={projectJsonLd} />
      <Link
        href="/projects"
        className="mb-10 inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--text-muted)] transition-colors hover:text-[var(--accent-primary)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Projects
      </Link>

      {/* Case Study Header */}
      <header className="space-y-6 border-b border-[var(--border-subtle)] pb-12">
        <NotchedDivider label={project.meta.category} />

        <div className="space-y-4">
          <h1 className="font-display text-4xl font-bold text-[var(--text-primary)] sm:text-5xl md:text-6xl">
            {project.meta.title}
          </h1>
          <p className="max-w-3xl text-lg leading-relaxed text-[var(--text-secondary)] sm:text-xl">
            {project.meta.tagline}
          </p>
        </div>

        {/* Structured Metadata Strip */}
        <div className="@container/meta">
          <dl className="grid grid-cols-1 gap-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 compact:px-[5vw] font-mono text-xs @min-[16rem]/meta:grid-cols-2 sm:@min-[36rem]/meta:grid-cols-4">
            <div className="min-w-0">
              <dt className="uppercase tracking-wider text-[var(--text-muted)]">Role</dt>
              <dd className="mt-1 break-words compact:[overflow-wrap:anywhere] font-medium text-[var(--text-primary)]">
                {project.meta.role}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="uppercase tracking-wider text-[var(--text-muted)]">Timeline</dt>
              <dd className="mt-1 break-words font-medium text-[var(--text-primary)]">
                {project.meta.timeline || project.meta.year}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="uppercase tracking-wider text-[var(--text-muted)]">
                Engineering Focus
              </dt>
              <dd className="mt-1 break-words compact:[overflow-wrap:anywhere] font-medium text-[var(--accent-secondary)]">
                {project.meta.highlightMetric}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="uppercase tracking-wider text-[var(--text-muted)]">Read Time</dt>
              <dd className="mt-1 inline-flex max-w-full flex-wrap items-center gap-1 font-medium text-[var(--text-primary)]">
                <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                <span>{project.readingTime}</span>
              </dd>
            </div>
          </dl>
        </div>

        {/* Links + Stack */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <div className="flex flex-wrap gap-2">
            {project.meta.techStack.map((tech) => (
              <span
                key={tech}
                className="rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-xs text-[var(--text-primary)] compact:max-w-full compact:[overflow-wrap:anywhere]"
              >
                {tech}
              </span>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {project.meta.githubUrl && (
              <a
                href={project.meta.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-tactile inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-2.5 font-mono text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
              >
                <Github className="h-4 w-4" />
                Source Code
              </a>
            )}
            {project.meta.liveUrl && (
              <a
                href={project.meta.liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-tactile inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-[var(--accent-primary-fg)]"
              >
                Live Demo
                <ArrowUpRight className="h-4 w-4" />
              </a>
            )}
          </div>
        </div>
      </header>

      {/* Hero Visual */}
      <div className="my-12">
        <TiltFrame chromeLabel={project.meta.previewLabel}>
          <div className="relative aspect-video w-full overflow-hidden">
            <Image
              src={project.meta.heroImage ?? project.meta.coverImage}
              alt={project.meta.heroAlt ?? project.meta.coverAlt}
              fill
              sizes="(max-width: 1200px) 100vw, 1080px"
              className="object-cover object-top"
              priority
            />
          </div>
        </TiltFrame>
      </div>

      {/* MDX Content + Mobile & Sticky TOC */}
      <div className="grid grid-cols-1 gap-12 xl:grid-cols-[minmax(0,1fr)_220px]">
        <div className="min-w-0">
          <MobileToc headings={headings} />
          <div className="prose-mdx min-w-0">
            <MDXContent components={mdxComponents} />
          </div>
        </div>
        <StickyToc headings={headings} />
      </div>

      {/* Next Project Footer Card */}
      {nextProject && nextProject.slug !== project.meta.slug && (
        <div className="mt-20 border-t border-[var(--border-subtle)] pt-12">
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--text-muted)]">
            Next Case Study
          </p>
          <Link
            href={`/projects/${nextProject.slug}`}
            className="group mt-3 flex items-center justify-between rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 transition-colors hover:border-[var(--accent-primary)] md:p-8"
          >
            <div className="min-w-0">
              <span className="font-mono text-xs text-[var(--accent-secondary)]">
                {nextProject.category}
              </span>
              <h2 className="mt-1 font-display text-2xl font-bold text-[var(--text-primary)] group-hover:text-[var(--accent-primary)] sm:text-3xl">
                {nextProject.title}
              </h2>
            </div>
            <ArrowRight className="h-6 w-6 text-[var(--text-muted)] transition-transform group-hover:translate-x-1.5 group-hover:text-[var(--accent-primary)]" />
          </Link>
        </div>
      )}
    </article>
  );
}
