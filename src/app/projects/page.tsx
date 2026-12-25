import type { Metadata } from 'next';
import { NotchedDivider } from '@/components/ui/notched-divider';
import { ProjectsArchive } from '@/components/sections/projects-archive';
import { getAllProjects } from '@/lib/mdx';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  path: '/projects',
  title: 'Projects',
  description:
    'Selected AI & full-stack software engineering case studies covering Hybrid GraphRAG, ReAct/MCP agents, Clean Architecture, and transactional .NET backend systems.',
});

export default function ProjectsPage() {
  const projects = getAllProjects();

  return (
    <div className="mx-auto max-w-[var(--container-max)] px-6 py-20 md:px-12 md:py-28">
      <div className="mb-12 max-w-2xl space-y-4">
        <NotchedDivider index="01" label="Project Archive" />
        <h1 className="font-display text-4xl font-bold text-[var(--text-primary)] sm:text-5xl">
          Selected Engineering Work
        </h1>
        <p className="text-base leading-relaxed text-[var(--text-secondary)]">
          Deep-dive case studies covering architecture trade-offs, database design, concurrency
          safeguards, and frontend engineering.
        </p>
      </div>

      <ProjectsArchive projects={projects} />
    </div>
  );
}
