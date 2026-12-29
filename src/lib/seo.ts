import type { Metadata } from 'next';
import { profile } from '@/data/profile';

export const SITE_URL = profile.siteUrl.replace(/\/$/, '');
export const DEFAULT_OG_IMAGE_PATH = '/images/og-cover-v2.jpg';
export const DEFAULT_OG_IMAGE_URL = `${SITE_URL}${DEFAULT_OG_IMAGE_PATH}`;

// Only publish dimensions for assets whose actual sizes are known.
const socialImageDetails: Record<string, { width: number; height: number; type: string }> = {
  [DEFAULT_OG_IMAGE_PATH]: { width: 1200, height: 630, type: 'image/jpeg' },
  '/images/graphrag-chat-preview.png': { width: 1024, height: 640, type: 'image/png' },
  '/images/glasses-ecommerce-preview.png': { width: 1024, height: 640, type: 'image/png' },
  '/images/reactivities-preview.png': { width: 1024, height: 576, type: 'image/png' },
  '/images/studyhub-grading.png': { width: 1200, height: 630, type: 'image/png' },
};

interface PageMetadataOptions {
  path: string;
  title?: string;
  seoTitle?: string;
  description: string;
  type?: 'website' | 'article';
  imagePath?: string;
  imageAlt?: string;
  publishedTime?: string;
  modifiedTime?: string;
}

export function buildPageMetadata({
  path,
  title,
  seoTitle,
  description,
  type = 'website',
  imagePath = DEFAULT_OG_IMAGE_PATH,
  imageAlt,
  publishedTime,
  modifiedTime,
}: PageMetadataOptions): Metadata {
  const normalizedPath = path === '/' ? '/' : path.startsWith('/') ? path : `/${path}`;
  const absoluteUrl = normalizedPath === '/' ? `${SITE_URL}/` : `${SITE_URL}${normalizedPath}`;
  const resolvedImageUrl = imagePath.startsWith('http')
    ? imagePath
    : `${SITE_URL}${imagePath.startsWith('/') ? imagePath : `/${imagePath}`}`;
  const alt = imageAlt ?? `${profile.name} — AI & Full-Stack Software Engineer Portfolio`;
  const documentTitle = seoTitle?.trim() || title;
  const fullTitle = title
    ? `${title} · ${profile.name}`
    : `${profile.name} — Software Engineer (.NET, Python & AI)`;

  return {
    ...(documentTitle ? { title: documentTitle } : {}),
    description,
    alternates: {
      canonical: absoluteUrl,
    },
    openGraph: {
      type,
      locale: 'en_US',
      url: absoluteUrl,
      siteName: `${profile.name} — Portfolio`,
      title: fullTitle,
      description,
      ...(publishedTime ? { publishedTime } : {}),
      ...(modifiedTime ? { modifiedTime } : {}),
      images: [
        {
          url: resolvedImageUrl,
          secureUrl: resolvedImageUrl,
          ...socialImageDetails[imagePath],
          alt,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description,
      images: [{ url: resolvedImageUrl, alt }],
    },
  };
}

export function buildHomeJsonLd(): Record<string, unknown> {
  const sameAs = profile.socials
    .filter((social) => social.href.startsWith('http'))
    .map((social) => social.href);

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Person',
        '@id': `${SITE_URL}/#person`,
        name: profile.name,
        alternateName: [profile.vietnameseName, 'thuannd-dev'],
        url: `${SITE_URL}/`,
        image: `${SITE_URL}${profile.about.portraitUrl}`,
        jobTitle: 'AI & Full-Stack Software Engineer (.NET / Python)',
        description: profile.tagline,
        email: `mailto:${profile.email}`,
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'Ho Chi Minh City',
          addressCountry: 'VN',
        },
        worksFor: {
          '@type': 'Organization',
          name: 'FPT Software HCM',
        },
        affiliation: {
          '@type': 'CollegeOrUniversity',
          name: 'FPT University HCM',
        },
        knowsAbout: [
          'Artificial Intelligence',
          'Hybrid GraphRAG',
          'ReAct Agents',
          'Model Context Protocol (MCP)',
          'C#',
          'ASP.NET Core',
          'Python',
          'FastAPI',
          'TypeScript',
          'Next.js',
          'PostgreSQL',
          'Qdrant',
          'Neo4j',
          'Clean Architecture',
          'Domain-Driven Design',
        ],
        sameAs,
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: `${SITE_URL}/`,
        name: `${profile.name} — Portfolio`,
        alternateName: 'thuannd.cv',
        description: profile.tagline,
        inLanguage: 'en',
        author: { '@id': `${SITE_URL}/#person` },
        publisher: { '@id': `${SITE_URL}/#person` },
      },
    ],
  };
}

interface ArticleJsonLdOptions {
  slug: string;
  title: string;
  summary: string;
  publishedAt: string;
  updatedAt?: string;
  tags: string[];
}

export function buildArticleJsonLd({
  slug,
  title,
  summary,
  publishedAt,
  updatedAt,
  tags,
}: ArticleJsonLdOptions): Record<string, unknown> {
  const url = `${SITE_URL}/articles/${slug}`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BlogPosting',
        '@id': `${url}#article`,
        headline: title,
        description: summary,
        url,
        mainEntityOfPage: {
          '@type': 'WebPage',
          '@id': url,
        },
        image: [DEFAULT_OG_IMAGE_URL],
        datePublished: publishedAt,
        dateModified: updatedAt ?? publishedAt,
        inLanguage: 'en',
        keywords: tags,
        author: {
          '@type': 'Person',
          '@id': `${SITE_URL}/#person`,
          name: profile.name,
          url: `${SITE_URL}/`,
        },
        publisher: {
          '@type': 'Person',
          '@id': `${SITE_URL}/#person`,
          name: profile.name,
          url: `${SITE_URL}/`,
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'Articles', item: `${SITE_URL}/articles` },
          { '@type': 'ListItem', position: 3, name: title, item: url },
        ],
      },
    ],
  };
}

interface ProjectJsonLdOptions {
  slug: string;
  title: string;
  summary: string;
  coverImage: string;
  techStack: string[];
  updatedAt?: string;
}

export function buildProjectJsonLd({
  slug,
  title,
  summary,
  coverImage,
  techStack,
  updatedAt,
}: ProjectJsonLdOptions): Record<string, unknown> {
  const url = `${SITE_URL}/projects/${slug}`;
  const imageUrl = coverImage.endsWith('.svg')
    ? DEFAULT_OG_IMAGE_URL
    : coverImage.startsWith('http')
      ? coverImage
      : `${SITE_URL}${coverImage.startsWith('/') ? coverImage : `/${coverImage}`}`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'TechArticle',
        '@id': `${url}#case-study`,
        headline: `${title} — Case Study`,
        description: summary,
        url,
        mainEntityOfPage: {
          '@type': 'WebPage',
          '@id': url,
        },
        image: [imageUrl],
        ...(updatedAt ? { dateModified: updatedAt } : {}),
        inLanguage: 'en',
        keywords: techStack,
        author: {
          '@type': 'Person',
          '@id': `${SITE_URL}/#person`,
          name: profile.name,
          url: `${SITE_URL}/`,
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'Projects', item: `${SITE_URL}/projects` },
          { '@type': 'ListItem', position: 3, name: title, item: url },
        ],
      },
    ],
  };
}
