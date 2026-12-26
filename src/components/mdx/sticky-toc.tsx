'use client';

import { useMemo } from 'react';
import { useActiveHeading } from '@/hooks/use-active-heading';
import type { TocHeading } from '@/lib/mdx';
import { cn } from '@/lib/utils';

interface StickyTocProps {
  headings: TocHeading[];
}

export function StickyToc({ headings }: StickyTocProps) {
  const headingIds = useMemo(() => headings.map((h) => h.id), [headings]);
  const activeId = useActiveHeading(headingIds, {
    offset: 128,
    enabled: headings.length > 0,
    fallbackFirst: true,
  });

  if (headings.length === 0) return null;

  return (
    <aside aria-label="Table of contents" className="hidden xl:block">
      <div className="sticky top-24 max-h-[calc(100vh-8rem)] space-y-3 overflow-y-auto border-l border-[var(--border-subtle)] pl-5 pr-2">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--text-muted)]">
          On this page
        </p>
        <ul className="space-y-2">
          {headings.map((heading) => {
            const active = activeId === heading.id;
            return (
              <li key={heading.id} className={heading.level === 3 ? 'pl-3' : undefined}>
                <a
                  href={`#${heading.id}`}
                  aria-current={active ? 'true' : undefined}
                  className={cn(
                    'block break-words rounded-sm font-mono text-xs leading-snug transition-colors',
                    active
                      ? 'font-semibold text-[var(--accent-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {heading.text}
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}
