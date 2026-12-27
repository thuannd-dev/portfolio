import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Calendar, Clock, RefreshCw } from 'lucide-react';
import { NotchedDivider } from '@/components/ui/notched-divider';
import { StickyToc } from '@/components/mdx/sticky-toc';
import { mdxComponents } from '@/components/mdx/mdx-components';
import { JsonLd } from '@/components/seo/json-ld';
import { compileMdxContent, getAllArticles, getArticleBySlug } from '@/lib/mdx';
import { buildArticleJsonLd, buildPageMetadata } from '@/lib/seo';

function formatIsoDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

interface ArticleDetailProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return getAllArticles().map((article) => ({ slug: article.slug }));
}

export async function generateMetadata({ params }: ArticleDetailProps): Promise<Metadata> {
  const { slug } = await params;
  const article = getArticleBySlug(slug);
  if (!article) return { title: 'Article Not Found' };

  return buildPageMetadata({
    path: `/articles/${slug}`,
    title: article.meta.title,
    description: article.meta.seoDescription,
    type: 'article',
    imageAlt: article.meta.title,
    publishedTime: article.meta.publishedAt,
    modifiedTime: article.meta.updatedAt,
  });
}

export default async function ArticleDetailPage({ params }: ArticleDetailProps) {
  const { slug } = await params;
  const article = getArticleBySlug(slug);

  if (!article) {
    notFound();
  }

  const { MDXContent, headings } = await compileMdxContent(article.content);
  const articleJsonLd = buildArticleJsonLd({
    slug,
    title: article.meta.title,
    summary: article.meta.summary,
    publishedAt: article.meta.publishedAt,
    updatedAt: article.meta.updatedAt,
    tags: article.meta.tags,
  });

  return (
    <article className="mx-auto max-w-[var(--container-max)] px-6 py-16 md:px-12 md:py-24">
      <JsonLd data={articleJsonLd} />
      <Link
        href="/articles"
        className="mb-10 inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--text-muted)] transition-colors hover:text-[var(--accent-primary)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Articles
      </Link>

      <header className="space-y-5 border-b border-[var(--border-subtle)] pb-10">
        <NotchedDivider label="Engineering Note" />

        <h1 className="max-w-3xl font-display text-3xl font-bold leading-tight text-[var(--text-primary)] sm:text-4xl md:text-5xl">
          {article.meta.title}
        </h1>

        <p className="max-w-2xl text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg">
          {article.meta.summary}
        </p>

        <div className="flex flex-wrap items-center gap-4 pt-2 font-mono text-xs text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5" />
            <time dateTime={article.meta.publishedAt}>
              {formatIsoDate(article.meta.publishedAt)}
            </time>
          </span>
          {article.meta.updatedAt && article.meta.updatedAt !== article.meta.publishedAt ? (
            <span className="inline-flex items-center gap-1.5">
              <RefreshCw className="h-3.5 w-3.5" />
              <span>
                Updated{' '}
                <time dateTime={article.meta.updatedAt}>
                  {formatIsoDate(article.meta.updatedAt)}
                </time>
              </span>
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" />
            {article.meta.readingTime}
          </span>
          <div className="flex flex-wrap gap-2">
            {article.meta.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-md bg-[var(--bg-surface)] px-2.5 py-0.5 text-[var(--accent-secondary)] ring-1 ring-inset ring-[var(--border-subtle)]"
              >
                #{tag}
              </span>
            ))}
          </div>
        </div>
      </header>

      <div className="mt-12 grid grid-cols-1 gap-12 xl:grid-cols-[minmax(0,1fr)_220px]">
        <div className="prose-mdx min-w-0">
          <MDXContent components={mdxComponents} />
        </div>
        <StickyToc headings={headings} />
      </div>
    </article>
  );
}
