import type { MetadataRoute } from 'next';
import { profile } from '@/data/profile';
import { getAllArticles, getAllProjects } from '@/lib/mdx';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = profile.siteUrl.replace(/\/$/, '');

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/`, priority: 1.0 },
    { url: `${baseUrl}/projects`, priority: 0.9 },
    { url: `${baseUrl}/articles`, priority: 0.85 },
    { url: `${baseUrl}/uses`, priority: 0.6 },
    { url: `${baseUrl}/contact`, priority: 0.8 },
  ];

  const projectRoutes: MetadataRoute.Sitemap = getAllProjects().map((project) => ({
    url: `${baseUrl}/projects/${project.slug}`,
    ...(project.updatedAt ? { lastModified: new Date(project.updatedAt) } : {}),
    priority: 0.85,
  }));

  const articleRoutes: MetadataRoute.Sitemap = getAllArticles().map((article) => ({
    url: `${baseUrl}/articles/${article.slug}`,
    lastModified: new Date(article.updatedAt ?? article.publishedAt),
    priority: 0.75,
  }));

  return [...staticRoutes, ...projectRoutes, ...articleRoutes];
}
