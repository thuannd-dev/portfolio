import type { Metadata } from 'next';
import { profile } from '@/data/profile';

export const SITE_URL = profile.siteUrl.replace(/\/$/, '');
export const DEFAULT_OG_IMAGE_PATH = '/images/og-cover.jpg';
export const DEFAULT_OG_IMAGE_URL = `${SITE_URL}${DEFAULT_OG_IMAGE_PATH}`;

interface PageMetadataOptions {
  path: string;
  title?: string;
  description: string;
  type?: 'website' | 'article';
  imagePath?: string;
  imageAlt?: string;
  publishedTime?: string;
}

export function buildPageMetadata({
  path,
  title,
  description,
  type = 'website',
  imagePath = DEFAULT_OG_IMAGE_PATH,
  imageAlt,
  publishedTime,
}: PageMetadataOptions): Metadata {
  const normalizedPath = path === '/' ? '/' : path.startsWith('/') ? path : `/${path}`;
  const absoluteUrl = normalizedPath === '/' ? `${SITE_URL}/` : `${SITE_URL}${normalizedPath}`;
  const resolvedImageUrl = imagePath.startsWith('http')
    ? imagePath
    : `${SITE_URL}${imagePath.startsWith('/') ? imagePath : `/${imagePath}`}`;
  const isDefaultCover = imagePath === DEFAULT_OG_IMAGE_PATH;
  const fullTitle = title
    ? `${title} · ${profile.name}`
    : `${profile.name} — AI & Full-Stack Software Engineer`;

  return {
    ...(title ? { title } : {}),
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
      images: [
        {
          url: resolvedImageUrl,
          secureUrl: resolvedImageUrl,
          ...(isDefaultCover ? { width: 1200, height: 630, type: 'image/jpeg' } : {}),
          alt: imageAlt ?? `${profile.name} — AI & Full-Stack Software Engineer Portfolio`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description,
      images: [resolvedImageUrl],
    },
  };
}
