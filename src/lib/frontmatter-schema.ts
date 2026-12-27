import { z } from 'zod';

export const FRONTMATTER_DISCIPLINES = [
  'AI & GraphRAG',
  '.NET Systems',
  'Real-Time & Canvas',
] as const;

export function isValidIsoCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

const isoDateSchema = z
  .string()
  .refine(isValidIsoCalendarDate, 'Expected a valid calendar date formatted as YYYY-MM-DD');

const publicAssetPathSchema = z
  .string()
  .min(2)
  .startsWith('/', 'Asset path must start with "/"');

export const projectFrontmatterSchema = z
  .object({
    title: z.string().trim().min(2),
    tagline: z.string().trim().min(10),
    summary: z.string().trim().min(20),
    seoDescription: z.string().trim().min(20).max(165),
    category: z.string().trim().min(2),
    year: z.string().trim().regex(/^\d{4}$/, 'Year must be a 4-digit string'),
    role: z.string().trim().min(2),
    timeline: z.string().trim().min(4),
    updatedAt: isoDateSchema.optional(),
    featured: z.boolean(),
    order: z.number().int().positive(),
    coverImage: publicAssetPathSchema,
    coverAlt: z.string().trim().min(5),
    heroImage: publicAssetPathSchema.optional(),
    heroAlt: z.string().trim().min(5).optional(),
    highlightMetric: z.string().trim().min(2),
    previewLabel: z.string().trim().min(2),
    disciplines: z.array(z.enum(FRONTMATTER_DISCIPLINES)).min(1),
    techStack: z.array(z.string().trim().min(1)).min(1),
    githubUrl: z.string().url().optional(),
    liveUrl: z.string().url().optional(),
  })
  .strict();

export const articleFrontmatterSchema = z
  .object({
    title: z.string().trim().min(5),
    summary: z.string().trim().min(20),
    seoDescription: z.string().trim().min(20).max(165),
    publishedAt: isoDateSchema,
    updatedAt: isoDateSchema.optional(),
    tags: z.array(z.string().trim().min(1)).min(1),
    featured: z.boolean().optional().default(false),
  })
  .strict()
  .refine((data) => !data.updatedAt || data.updatedAt >= data.publishedAt, {
    message: 'updatedAt cannot precede publishedAt',
    path: ['updatedAt'],
  });
