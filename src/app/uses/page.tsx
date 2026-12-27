import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { NotchedDivider } from '@/components/ui/notched-divider';
import { usesCategories } from '@/data/uses';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  path: '/uses',
  title: 'Uses',
  description:
    'Editors, engineering stack, DevOps tools, and workstation hardware I use daily to build software.',
});

export default function UsesPage() {
  return (
    <div className="mx-auto max-w-[var(--container-max)] px-6 py-20 md:px-12 md:py-28">
      <div className="mb-16 max-w-2xl space-y-4">
        <NotchedDivider index="03" label="Workspace & Tools" />
        <h1 className="font-display text-4xl font-bold text-[var(--text-primary)] sm:text-5xl">
          Uses & Engineering Setup
        </h1>
        <p className="text-base leading-relaxed text-[var(--text-secondary)]">
          A curated snapshot of the editors, backend/frontend tools, observability stack, and
          hardware that power my daily workflow.
        </p>
      </div>

      <div className="space-y-16">
        {usesCategories.map((category) => (
          <section key={category.index} className="space-y-6">
            <div className="flex flex-col justify-between gap-2 border-b border-[var(--border-subtle)] pb-4 sm:flex-row sm:items-baseline">
              <div className="flex items-baseline gap-3">
                <span className="font-mono text-sm font-bold text-[var(--accent-primary)]">
                  {category.index}
                </span>
                <h2 className="min-w-0 font-display text-2xl font-bold text-[var(--text-primary)]">
                  {category.title}
                </h2>
              </div>
              <p className="font-mono text-xs text-[var(--text-muted)]">{category.subtitle}</p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {category.items.map((item) => (
                <div
                  key={item.name}
                  className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/65 p-5 transition-colors hover:border-[var(--border-accent)]"
                >
                  <h3 className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                    {item.name}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="mt-20 border-t border-[var(--border-subtle)] pt-10">
        <Link
          href="/contact"
          className="group inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--accent-primary)]"
        >
          Curious about my workflow or tech stack? Reach out
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
        </Link>
      </div>
    </div>
  );
}
