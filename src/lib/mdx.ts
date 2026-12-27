import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { evaluate } from '@mdx-js/mdx';
import * as runtime from 'react/jsx-runtime';
import remarkGfm from 'remark-gfm';
import rehypeSlug from 'rehype-slug';
import rehypePrettyCode from 'rehype-pretty-code';
import type { z } from 'zod';
import {
  articleFrontmatterSchema,
  projectFrontmatterSchema,
} from '@/lib/frontmatter-schema';

const CONTENT_ROOT = path.join(process.cwd(), 'content');

export type ProjectFrontmatter = z.infer<typeof projectFrontmatterSchema> & {
  slug: string;
};

export type ArticleFrontmatter = z.infer<typeof articleFrontmatterSchema> & {
  slug: string;
  readingTime: string;
};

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
      return { file, slug, data, content };
    });
}

export function getAllProjects(): ProjectFrontmatter[] {
  return readMdxDir('projects')
    .map(({ file, slug, data }) => {
      const parsed = projectFrontmatterSchema.safeParse(data);
      if (!parsed.success) {
        const issues = parsed.error.issues
          .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
          .join('; ');
        throw new Error(`Invalid frontmatter in content/projects/${file}: ${issues}`);
      }
      return {
        slug,
        ...parsed.data,
      };
    })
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
    .map(({ file, slug, data, content }) => {
      const parsed = articleFrontmatterSchema.safeParse(data);
      if (!parsed.success) {
        const issues = parsed.error.issues
          .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
          .join('; ');
        throw new Error(`Invalid frontmatter in content/articles/${file}: ${issues}`);
      }
      return {
        slug,
        ...parsed.data,
        readingTime: estimateReadingTime(content),
      };
    })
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
            dark: 'github-dark-default',
            light: 'github-light-default',
          },
          keepBackground: false,
        },
      ],
    ],
  });

  return { MDXContent, headings };
}
