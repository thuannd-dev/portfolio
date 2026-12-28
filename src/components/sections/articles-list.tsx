'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Calendar, Clock, RotateCcw, Search } from 'lucide-react';
import { UrlSearchSync } from '@/components/ui/url-search-sync';
import type { ArticleFrontmatter } from '@/lib/mdx';
import { formatCalendarDate } from '@/lib/date';
import { cn } from '@/lib/utils';

function syncArticlesUrl(nextTag: string, nextQuery: string) {
  const url = new URL(window.location.href);
  if (nextTag === 'All') {
    url.searchParams.delete('tag');
  } else {
    url.searchParams.set('tag', nextTag);
  }
  if (nextQuery.length === 0) {
    url.searchParams.delete('q');
  } else {
    url.searchParams.set('q', nextQuery);
  }
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

export function ArticlesList({ articles }: { articles: ArticleFrontmatter[] }) {
  const [query, setQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('All');

  const allTags = useMemo(() => {
    const tagSet = new Set<string>();
    articles.forEach((a) => a.tags.forEach((t) => tagSet.add(t)));
    return ['All', ...Array.from(tagSet)];
  }, [articles]);

  const syncFromUrl = useCallback(() => {
    const params = new URLSearchParams(window.location.search);
    const rawTag = params.get('tag');
    const validTag = rawTag && allTags.includes(rawTag) ? rawTag : 'All';
    setSelectedTag(validTag);
    setQuery(params.get('q') ?? '');
  }, [allTags]);

  useEffect(() => {
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, [syncFromUrl]);

  function handleSelectTag(tag: string) {
    setSelectedTag(tag);
    syncArticlesUrl(tag, query);
  }

  function handleQueryChange(nextQuery: string) {
    setQuery(nextQuery);
    syncArticlesUrl(selectedTag, nextQuery);
  }

  function handleClearFilters() {
    setSelectedTag('All');
    setQuery('');
    syncArticlesUrl('All', '');
  }

  const filtered = useMemo(() => {
    return articles.filter((article) => {
      const matchesTag = selectedTag === 'All' || article.tags.includes(selectedTag);
      const q = query.trim().toLowerCase();
      const matchesQuery =
        !q ||
        article.title.toLowerCase().includes(q) ||
        article.summary.toLowerCase().includes(q) ||
        article.tags.some((t) => t.toLowerCase().includes(q));
      return matchesTag && matchesQuery;
    });
  }, [articles, query, selectedTag]);

  return (
    <div className="space-y-10">
      <UrlSearchSync onSearchChange={syncFromUrl} />
      {/* Search + Tag Bar */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div
          role="group"
          aria-label="Filter articles by topic"
          className="flex flex-wrap gap-1.5"
        >
          {allTags.map((tag) => {
            const active = selectedTag === tag;
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectTag(tag)}
                className={cn(
                  'cursor-pointer rounded-full border px-3.5 py-1.5 font-mono text-xs transition-colors',
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] font-semibold text-[var(--accent-primary-fg)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                )}
              >
                {tag}
              </button>
            );
          })}
        </div>

        <label className="relative block w-full md:w-72">
          <span className="sr-only">Search articles</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder="Search articles..."
            className="w-full rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] py-2 pl-10 pr-4 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </label>
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {filtered.length === 1
          ? 'Showing 1 matching article.'
          : `Showing ${filtered.length} matching articles.`}
      </p>

      {/* Article Rows */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 compact:px-[5vw] text-center font-mono text-sm text-[var(--text-muted)]">
          <p className="max-w-md">No articles match your current filter.</p>
          <button
            type="button"
            onClick={handleClearFilters}
            className="inline-flex max-w-full cursor-pointer items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-primary)] px-4 py-2 font-mono text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            Clear filters
          </button>
        </div>
      ) : (
        <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
          {filtered.map((article) => (
            <Link
              key={article.slug}
              href={`/articles/${article.slug}`}
              className="group block py-8 transition-colors hover:bg-[var(--bg-surface)]/50 sm:px-5"
            >
              <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
                <div className="max-w-2xl space-y-2.5">
                  <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5" />
                      <time dateTime={article.publishedAt}>
                        {formatCalendarDate(article.publishedAt, 'short')}
                      </time>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" />
                      {article.readingTime}
                    </span>
                  </div>

                  <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] transition-colors group-hover:text-[var(--accent-primary)]">
                    {article.title}
                  </h2>

                  <p className="text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
                    {article.summary}
                  </p>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {article.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--accent-secondary)] ring-1 ring-inset ring-[var(--border-subtle)]"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>

                <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-[var(--text-muted)] transition-colors group-hover:text-[var(--accent-primary)] md:mt-6">
                  Read
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
