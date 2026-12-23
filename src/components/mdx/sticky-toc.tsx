'use client';

import { useEffect, useState } from 'react';
import type { TocHeading } from '@/lib/mdx';
import { cn } from '@/lib/utils';

interface StickyTocProps {
  headings: TocHeading[];
}

export function StickyToc({ headings }: StickyTocProps) {
  const [activeId, setActiveId] = useState<string>(headings[0]?.id ?? '');

  useEffect(() => {
    if (headings.length === 0) return;

    const elements = headings
      .map((h) => document.getElementById(h.id))
      .filter((el): el is HTMLElement => Boolean(el));

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible?.target.id) {
          setActiveId(visible.target.id);
        }
      },
      { rootMargin: '-15% 0px -70% 0px', threshold: 0.1 }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [headings]);

  if (headings.length === 0) return null;

  return (
    <aside aria-label="Table of contents" className="hidden xl:block">
      <div className="sticky top-24 space-y-3 border-l border-[var(--border-subtle)] pl-5">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--text-muted)]">
          {'// On this page'}
        </p>
        <ul className="space-y-2">
          {headings.map((heading) => {
            const active = activeId === heading.id;
            return (
              <li key={heading.id} className={heading.level === 3 ? 'pl-3' : undefined}>
                <a
                  href={`#${heading.id}`}
                  className={cn(
                    'block break-words font-mono text-xs leading-snug transition-colors',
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
