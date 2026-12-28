'use client';

import { useMemo, useRef, type MouseEvent as ReactMouseEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { useActiveHeading } from '@/hooks/use-active-heading';
import { useMotionPreference } from '@/hooks/use-motion-preference';
import type { TocHeading } from '@/lib/mdx';
import { cn } from '@/lib/utils';

interface StickyTocProps {
  headings: TocHeading[];
}

export function MobileToc({ headings }: StickyTocProps) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const prefersReducedMotion = useMotionPreference();

  if (headings.length === 0) return null;

  function handleLinkClick(event: ReactMouseEvent<HTMLAnchorElement>, id: string) {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    ) {
      return;
    }

    const target = document.getElementById(id);
    if (!target) return;

    event.preventDefault();
    if (detailsRef.current) {
      detailsRef.current.open = false;
    }

    target.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'start',
    });
    window.history.replaceState(null, '', `#${encodeURIComponent(id)}`);

    if (!target.hasAttribute('tabindex')) {
      target.setAttribute('tabindex', '-1');
    }
    target.focus({ preventScroll: true });
  }

  return (
    <details
      ref={detailsRef}
      data-mobile-toc=""
      className="group mb-8 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] xl:hidden"
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 compact:px-[4vw] py-3 font-mono text-xs font-semibold uppercase tracking-[0.16em] text-[var(--text-primary)] select-none [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 break-words">On this page ({headings.length})</span>
        <ChevronDown
          aria-hidden="true"
          className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-200 group-open:rotate-180"
        />
      </summary>
      <nav
        aria-label="On this page"
        className="border-t border-[var(--border-subtle)] px-4 compact:px-[4vw] py-3"
      >
        <ul className="space-y-2">
          {headings.map((heading) => (
            <li key={heading.id} className={heading.level === 3 ? 'pl-3' : undefined}>
              <a
                href={`#${heading.id}`}
                onClick={(e) => handleLinkClick(e, heading.id)}
                className="block break-words rounded-sm py-0.5 font-mono text-xs leading-snug text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-primary)]"
              >
                {heading.text}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </details>
  );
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
