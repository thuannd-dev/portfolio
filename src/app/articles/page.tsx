import type { Metadata } from 'next';
import { NotchedDivider } from '@/components/ui/notched-divider';
import { ArticlesList } from '@/components/sections/articles-list';
import { getAllArticles } from '@/lib/mdx';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  path: '/articles',
  title: 'Articles',
  description:
    'Engineering notes on Hybrid GraphRAG retrieval, ReAct & MCP agent orchestration, .NET concurrency, Clean Architecture, and database reliability.',
});

export default function ArticlesPage() {
  const articles = getAllArticles();

  return (
    <div className="mx-auto max-w-[var(--container-max)] px-6 py-20 md:px-12 md:py-28">
      <div className="mb-12 max-w-2xl space-y-4">
        <NotchedDivider index="02" label="Engineering Blog" />
        <h1 className="font-display text-4xl font-bold text-[var(--text-primary)] sm:text-5xl">
          Technical Articles & Notes
        </h1>
        <p className="text-base leading-relaxed text-[var(--text-secondary)]">
          Engineering notes on multilingual Hybrid GraphRAG pipelines, bounded ReAct &amp; MCP
          agent runtimes, and SQL Server concurrency in .NET backends.
        </p>
      </div>

      <ArticlesList articles={articles} />
    </div>
  );
}
