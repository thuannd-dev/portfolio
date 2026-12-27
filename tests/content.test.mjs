import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import matter from 'gray-matter';

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');
const PROJECTS_DIR = path.join(ROOT, 'content', 'projects');
const ARTICLES_DIR = path.join(ROOT, 'content', 'articles');
const ALLOWED_DISCIPLINES = new Set(['AI & GraphRAG', '.NET Systems', 'Real-Time & Canvas']);
const DIAGRAM_CONFIG_FILE = path.join(
  ROOT,
  'src',
  'components',
  'mdx',
  'architecture',
  'diagram-configs.ts'
);

function isValidIsoCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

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

function extractBalancedArray(source, startIndex) {
  const openBracket = source.indexOf('[', startIndex);
  assert.ok(openBracket !== -1, 'Expected array opening bracket');
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let escaped = false;

  for (let i = openBracket; i < source.length; i += 1) {
    const ch = source[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (!inDouble && ch === "'") inSingle = !inSingle;
    else if (!inSingle && ch === '"') inDouble = !inDouble;
    else if (!inSingle && !inDouble) {
      if (ch === '[') depth += 1;
      else if (ch === ']') {
        depth -= 1;
        if (depth === 0) {
          return { slice: source.slice(openBracket, i + 1), end: i + 1 };
        }
      }
    }
  }
  throw new Error('Unterminated array in diagram-configs.ts');
}

describe('MDX content, diagram graph & public asset integrity', () => {
  it('validates all project case studies, frontmatter, seoDescription, images, and diagram variants', () => {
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
        typeof data.seoDescription === 'string' &&
          data.seoDescription.trim().length >= 20 &&
          data.seoDescription.trim().length <= 165,
        `${file}: seoDescription must be 20–165 chars`
      );
      assert.equal(typeof data.featured, 'boolean', `${file}: featured must be a boolean`);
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
      for (const discipline of data.disciplines) {
        assert.ok(
          ALLOWED_DISCIPLINES.has(discipline),
          `${file}: unknown discipline "${discipline}" (allowed: ${[...ALLOWED_DISCIPLINES].join(', ')})`
        );
      }
      if (data.updatedAt !== undefined) {
        assert.ok(
          isValidIsoCalendarDate(data.updatedAt),
          `${file}: updatedAt "${data.updatedAt}" must be a valid calendar date YYYY-MM-DD`
        );
      }
      if (file === 'reactivities.mdx') {
        assert.doesNotMatch(
          content,
          /cursor pagination/i,
          'reactivities.mdx must not claim cursor pagination (GetActivityList returns ToListAsync)'
        );
      }
      assert.equal(typeof data.order, 'number', `${file}: order must be a number`);
      assert.ok(!orders.has(data.order), `${file}: duplicate project order ${data.order}`);
      orders.add(data.order);

      assertPublicAssetExists(data.coverImage, `${file} coverImage`);
      if (data.heroImage) {
        assertPublicAssetExists(data.heroImage, `${file} heroImage`);
      }

      for (const match of content.matchAll(/<ShowcaseFigure[\s\S]*?src="([^"]+)"/g)) {
        assertPublicAssetExists(match[1], `${file} ShowcaseFigure`);
      }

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

  it('validates all engineering articles frontmatter, seoDescription, ISO dates, and cross-links', () => {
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
      assert.ok(
        typeof data.seoDescription === 'string' &&
          data.seoDescription.trim().length >= 20 &&
          data.seoDescription.trim().length <= 165,
        `${file}: seoDescription must be 20–165 chars`
      );
      assert.ok(
        isValidIsoCalendarDate(data.publishedAt),
        `${file}: publishedAt "${data.publishedAt}" must be a valid calendar date YYYY-MM-DD`
      );
      if (data.updatedAt !== undefined) {
        assert.ok(
          isValidIsoCalendarDate(data.updatedAt),
          `${file}: updatedAt "${data.updatedAt}" must be a valid calendar date YYYY-MM-DD`
        );
        assert.ok(
          data.updatedAt >= data.publishedAt,
          `${file}: updatedAt (${data.updatedAt}) cannot precede publishedAt (${data.publishedAt})`
        );
      }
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

  it('validates architecture diagram graph integrity (unique node IDs and valid edge endpoints)', () => {
    const src = fs.readFileSync(DIAGRAM_CONFIG_FILE, 'utf8');
    let searchPos = 0;
    let verifiedViews = 0;

    while (true) {
      const nodesKey = src.indexOf('nodes: [', searchPos);
      if (nodesKey === -1) break;

      const nodesArr = extractBalancedArray(src, nodesKey);
      const edgesKey = src.indexOf('edges: [', nodesArr.end);
      assert.ok(edgesKey !== -1, 'Expected edges array following nodes array');
      const edgesArr = extractBalancedArray(src, edgesKey);

      const nodeIds = [...nodesArr.slice.matchAll(/\bid:\s*'([^']+)'/g)].map((m) => m[1]);
      assert.ok(nodeIds.length > 0, 'Diagram view must define at least one node');
      const uniqueIds = new Set(nodeIds);
      assert.equal(
        uniqueIds.size,
        nodeIds.length,
        `Duplicate node ID(s) detected in diagram view: ${nodeIds.join(', ')}`
      );

      const edgeIds = [...edgesArr.slice.matchAll(/\bid:\s*'([^']+)'/g)].map((m) => m[1]);
      assert.ok(edgeIds.length > 0, 'Diagram view must define at least one edge');
      assert.equal(new Set(edgeIds).size, edgeIds.length, 'Duplicate edge ID(s) detected');

      for (const edgeMatch of edgesArr.slice.matchAll(/from:\s*'([^']+)'[\s\S]*?to:\s*'([^']+)'/g)) {
        const [, from, to] = edgeMatch;
        assert.ok(uniqueIds.has(from), `Edge references unknown source node "${from}"`);
        assert.ok(uniqueIds.has(to), `Edge references unknown target node "${to}"`);
      }

      verifiedViews += 1;
      searchPos = edgesArr.end;
    }

    assert.ok(verifiedViews >= 5, `Expected at least 5 diagram views, verified ${verifiedViews}`);
  });

  it('verifies core profile assets exist and legacy OG images are cleaned up', () => {
    assertPublicAssetExists('/resume.pdf', 'profile resumeUrl');
    assertPublicAssetExists('/images/og-cover-v2.jpg', 'default OpenGraph cover v2');
    assertPublicAssetExists('/images/portrait-halfbody.jpg', 'profile portrait');
    assert.equal(
      fs.existsSync(path.join(PUBLIC_DIR, 'images', 'og-cover.jpg')),
      false,
      'Legacy og-cover.jpg should be removed'
    );
    assert.equal(
      fs.existsSync(path.join(PUBLIC_DIR, 'images', 'og-image.png')),
      false,
      'Legacy og-image.png should be removed'
    );
  });
});
