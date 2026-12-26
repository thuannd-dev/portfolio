import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import matter from 'gray-matter';

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');
const PROJECTS_DIR = path.join(ROOT, 'content', 'projects');
const ARTICLES_DIR = path.join(ROOT, 'content', 'articles');
const DIAGRAM_CONFIG_FILE = path.join(
  ROOT,
  'src',
  'components',
  'mdx',
  'architecture',
  'diagram-configs.ts'
);

function readMdxFiles(dir) {
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.mdx'))
    .map((file) => {
      const fullPath = path.join(dir, file);
      const raw = fs.readFileSync(fullPath, 'utf8');
      const { data, content } = matter(raw);
      return { file, slug: file.replace(/\.mdx$/, ''), data, content };
    });
}

function assertPublicAssetExists(assetPath, context) {
  assert.equal(
    typeof assetPath,
    'string',
    `${context}: expected asset path string`
  );
  assert.ok(
    assetPath.startsWith('/'),
    `${context}: asset path "${assetPath}" must start with "/"`
  );
  const absPath = path.join(PUBLIC_DIR, assetPath.slice(1));
  assert.ok(
    fs.existsSync(absPath),
    `${context}: missing public asset "${assetPath}" (${absPath})`
  );
  const stats = fs.statSync(absPath);
  assert.ok(stats.size > 0, `${context}: public asset "${assetPath}" is empty`);
}

describe('MDX content & public asset integrity', () => {
  it('validates all project case studies, frontmatter, images, and diagram variants', () => {
    const projects = readMdxFiles(PROJECTS_DIR);
    assert.ok(projects.length > 0, 'Expected at least one project MDX file');

    const diagramSource = fs.readFileSync(DIAGRAM_CONFIG_FILE, 'utf8');
    const projectSlugs = new Set(projects.map((p) => p.slug));
    const articleSlugs = new Set(readMdxFiles(ARTICLES_DIR).map((a) => a.slug));
    const orders = new Set();

    for (const { file, data, content } of projects) {
      assert.ok(
        typeof data.title === 'string' && data.title.trim().length > 0,
        `${file}: missing title`
      );
      assert.ok(
        typeof data.summary === 'string' && data.summary.trim().length >= 20,
        `${file}: missing or too-short summary`
      );
      assert.ok(
        Array.isArray(data.techStack) && data.techStack.length > 0,
        `${file}: techStack must be a non-empty array`
      );
      assert.ok(
        typeof data.previewLabel === 'string' && data.previewLabel.trim().length > 0,
        `${file}: missing previewLabel`
      );
      assert.ok(
        Array.isArray(data.disciplines) && data.disciplines.length > 0,
        `${file}: disciplines must be a non-empty array`
      );
      assert.equal(typeof data.order, 'number', `${file}: order must be a number`);
      assert.ok(!orders.has(data.order), `${file}: duplicate project order ${data.order}`);
      orders.add(data.order);

      assertPublicAssetExists(data.coverImage, `${file} coverImage`);
      if (data.heroImage) {
        assertPublicAssetExists(data.heroImage, `${file} heroImage`);
      }

      // Verify every <ShowcaseFigure src="..." /> points to a real file
      for (const match of content.matchAll(/<ShowcaseFigure[\s\S]*?src="([^"]+)"/g)) {
        assertPublicAssetExists(match[1], `${file} ShowcaseFigure`);
      }

      // Verify every <ArchitectureDiagram variant="..." /> exists in diagram-configs.ts
      for (const match of content.matchAll(/<ArchitectureDiagram[\s\S]*?variant="([^"]+)"/g)) {
        const variant = match[1];
        const hasKey =
          diagramSource.includes(`'${variant}':`) ||
          diagramSource.includes(`${variant}:`);
        assert.ok(
          hasKey,
          `${file}: ArchitectureDiagram variant "${variant}" not found in diagram-configs.ts`
        );
      }

      // Verify internal markdown cross-links point to real projects or articles
      for (const match of content.matchAll(/\]\(\/(projects|articles)\/([a-z0-9-]+)\)/g)) {
        const [, kind, slug] = match;
        const validSet = kind === 'projects' ? projectSlugs : articleSlugs;
        assert.ok(
          validSet.has(slug),
          `${file}: broken internal cross-link "/${kind}/${slug}"`
        );
      }
    }
  });

  it('validates all engineering articles frontmatter, ISO publish dates, and cross-links', () => {
    const articles = readMdxFiles(ARTICLES_DIR);
    assert.ok(articles.length > 0, 'Expected at least one article MDX file');
    const projectSlugs = new Set(readMdxFiles(PROJECTS_DIR).map((p) => p.slug));
    const articleSlugs = new Set(articles.map((a) => a.slug));

    for (const { file, data, content } of articles) {
      assert.ok(
        typeof data.title === 'string' && data.title.trim().length > 0,
        `${file}: missing title`
      );
      assert.ok(
        typeof data.summary === 'string' && data.summary.trim().length >= 20,
        `${file}: missing or too-short summary`
      );
      assert.match(
        String(data.publishedAt ?? ''),
        /^\d{4}-\d{2}-\d{2}$/,
        `${file}: publishedAt must be ISO YYYY-MM-DD`
      );
      assert.ok(
        Array.isArray(data.tags) && data.tags.length > 0,
        `${file}: tags must be a non-empty array`
      );

      for (const match of content.matchAll(/\]\(\/(projects|articles)\/([a-z0-9-]+)\)/g)) {
        const [, kind, slug] = match;
        const validSet = kind === 'projects' ? projectSlugs : articleSlugs;
        assert.ok(
          validSet.has(slug),
          `${file}: broken internal cross-link "/${kind}/${slug}"`
        );
      }
    }
  });

  it('verifies core profile assets exist in public/', () => {
    assertPublicAssetExists('/resume.pdf', 'profile resumeUrl');
    assertPublicAssetExists('/images/og-cover.jpg', 'default OpenGraph cover');
    assertPublicAssetExists('/images/portrait-halfbody.jpg', 'profile portrait');
  });
});
