import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { evaluate } from '@mdx-js/mdx';
import * as runtime from 'react/jsx-runtime';
import remarkGfm from 'remark-gfm';
import rehypeSlug from 'rehype-slug';
import rehypePrettyCode from 'rehype-pretty-code';

const CONTENT_ROOT = path.join(process.cwd(), 'content');

export interface ProjectFrontmatter {
  slug: string;
  title: string;
  tagline: string;
  summary: string;
  category: string;
  year: string;
  role: string;
  timeline: string;
  featured: boolean;
  order: number;
  coverImage: string;
  coverAlt: string;
  heroImage?: string;
  heroAlt?: string;
  highlightMetric: string;
  previewLabel: string;
  disciplines: string[];
  techStack: string[];
  githubUrl?: string;
  liveUrl?: string;
}

export interface ArticleFrontmatter {
  slug: string;
  title: string;
  summary: string;
  publishedAt: string;
  tags: string[];
  featured?: boolean;
  readingTime: string;
}

export interface TocHeading {
  id: string;
  text: string;
  level: number;
}

interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: unknown[];
}

function isHastNode(value: unknown): value is HastNode {
  return typeof value === 'object' && value !== null && 'type' in value;
}

function getHastText(node: unknown): string {
  if (!isHastNode(node)) return '';
  if (node.type === 'text' && typeof node.value === 'string') {
    return node.value;
  }
  if (!Array.isArray(node.children)) return '';
  return node.children.map(getHastText).join('');
}

function collectHeadingsFromHast(node: unknown, out: TocHeading[]): void {
  if (!isHastNode(node)) return;

  if (node.type === 'element' && (node.tagName === 'h2' || node.tagName === 'h3')) {
    const id = typeof node.properties?.id === 'string' ? node.properties.id : '';
    const text = getHastText(node).trim();
    if (id && text) {
      out.push({
        id,
        text,
        level: node.tagName === 'h2' ? 2 : 3,
      });
    }
    return;
  }

  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      collectHeadingsFromHast(child, out);
    }
  }
}

export function estimateReadingTime(content: string): string {
  const plainText = content
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_`[\]()]/g, ' ');
  const words = plainText.trim().split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.ceil(words / 210));
  return `${minutes} min read`;
}

function readMdxDir(subdir: 'projects' | 'articles') {
  const dir = path.join(CONTENT_ROOT, subdir);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.mdx'))
    .map((file) => {
      const slug = file.replace(/\.mdx$/, '');
      const fullPath = path.join(dir, file);
      const raw = fs.readFileSync(fullPath, 'utf-8');
      const { data, content } = matter(raw);
      return { slug, data, content };
    });
}

export function getAllProjects(): ProjectFrontmatter[] {
  return readMdxDir('projects')
    .map(({ slug, data }) => ({
      slug,
      title: String(data.title ?? slug),
      tagline: String(data.tagline ?? ''),
      summary: String(data.summary ?? ''),
      category: String(data.category ?? 'Engineering'),
      year: String(data.year ?? '2026'),
      role: String(data.role ?? 'Full-Stack Engineer'),
      timeline: String(data.timeline ?? ''),
      featured: Boolean(data.featured),
      order: Number(data.order ?? 99),
      coverImage: String(data.coverImage ?? '/images/graphrag-chat-preview.png'),
      coverAlt: String(data.coverAlt ?? String(data.title ?? slug)),
      heroImage: data.heroImage ? String(data.heroImage) : undefined,
      heroAlt: data.heroAlt ? String(data.heroAlt) : undefined,
      highlightMetric: String(data.highlightMetric ?? ''),
      previewLabel: String(data.previewLabel ?? 'Product Preview'),
      disciplines: Array.isArray(data.disciplines) ? data.disciplines.map(String) : [],
      techStack: Array.isArray(data.techStack) ? data.techStack.map(String) : [],
      githubUrl: data.githubUrl ? String(data.githubUrl) : undefined,
      liveUrl: data.liveUrl ? String(data.liveUrl) : undefined,
    }))
    .sort((a, b) => a.order - b.order);
}

export function getFeaturedProjects(): ProjectFrontmatter[] {
  return getAllProjects().filter((p) => p.featured);
}

export function getProjectBySlug(slug: string) {
  const filePath = path.join(CONTENT_ROOT, 'projects', `${slug}.mdx`);
  if (!fs.existsSync(filePath)) return null;

  const raw = fs.readFileSync(filePath, 'utf-8');
  const { content } = matter(raw);
  const all = getAllProjects();
  const meta = all.find((p) => p.slug === slug);
  if (!meta) return null;

  return {
    meta,
    content,
    readingTime: estimateReadingTime(content),
  };
}

export function getAllArticles(): ArticleFrontmatter[] {
  return readMdxDir('articles')
    .map(({ slug, data, content }) => ({
      slug,
      title: String(data.title ?? slug),
      summary: String(data.summary ?? ''),
      publishedAt: String(data.publishedAt ?? '2026-01-01'),
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      featured: Boolean(data.featured),
      readingTime: estimateReadingTime(content),
    }))
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
}

export function getArticleBySlug(slug: string) {
  const filePath = path.join(CONTENT_ROOT, 'articles', `${slug}.mdx`);
  if (!fs.existsSync(filePath)) return null;

  const raw = fs.readFileSync(filePath, 'utf-8');
  const { content } = matter(raw);
  const meta = getAllArticles().find((a) => a.slug === slug);
  if (!meta) return null;

  return {
    meta,
    content,
  };
}

export async function compileMdxContent(source: string) {
  const headings: TocHeading[] = [];

  const { default: MDXContent } = await evaluate(source, {
    ...runtime,
    remarkPlugins: [remarkGfm],
    rehypePlugins: [
      rehypeSlug,
      () => (tree: unknown) => {
        collectHeadingsFromHast(tree, headings);
      },
      [
        rehypePrettyCode,
        {
          theme: {
            dark: 'vitesse-dark',
            light: 'vitesse-light',
          },
          keepBackground: false,
        },
      ],
    ],
  });

  return { MDXContent, headings };
}
