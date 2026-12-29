import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import matter from 'gray-matter';
import { reportingOrigin, reportOnlyHeaders } from '../src/lib/csp-config.ts';
import { receiveReports } from '../src/lib/csp-reports.ts';
import {
  articleFrontmatterSchema,
  FRONTMATTER_DISCIPLINES,
  isValidIsoCalendarDate,
  projectFrontmatterSchema,
} from '../src/lib/frontmatter-schema.ts';
import { PROJECT_DISCIPLINES } from '../src/lib/project-disciplines.ts';
import { previewFor } from '../src/data/project-previews.ts';
import { approach, lidAngle } from '../src/components/three/devices/device-motion.ts';
import { tiltAxis } from '../src/components/three/devices/device-motion.ts';
import { createModelCache, createPreviewPool } from '../src/components/three/devices/device-resources.ts';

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

it('the root layout and typography build without Google Fonts network access', () => {
  const layout = fs.readFileSync(path.join(ROOT, 'src/app/layout.tsx'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src/styles/fonts.css'), 'utf8');
  assert.doesNotMatch(layout, /next\/font\/google/);
  assert.doesNotMatch(css, /https?:\/\//);

  const files = new Set([...css.matchAll(/url\(["']?([^"'\s)]+)/g)].map((match) => match[1]));
  assert.ok(files.size > 0, 'Expected local font assets');
  for (const file of files) {
    const data = fs.readFileSync(path.join(ROOT, 'src/styles', file));
    assert.equal(data.toString('ascii', 0, 4), 'wOF2', file);
  }
});

describe('MDX content, diagram graph & public asset integrity', () => {
  it('keeps the synthetic GraphRAG example to four direct references with separate evidence', () => {
    const { content } = readMdxFiles(PROJECTS_DIR).find(
      (p) => p.slug === 'hybrid-graphrag-agent-platform'
    );
    const section = content.split('### 5. Illustrative')[1]?.split('\n## ')[0];
    assert.ok(section?.includes('Synthetic Data'));
    assert.doesNotMatch(section, /multi[- ]hop/i);
    const [intro, edges, results] = section.split('```');
    assert.match(intro, /Graph expansion from `GID-402`/i);
    assert.match(intro, /SPEC-DB-014/);
    const rows = edges.trim().split('\n').slice(1);
    assert.equal(rows.length, 4);
    for (const [node, verb] of [
      ['B-ORD-02', 'reads'],
      ['SCR-ORD-003', 'displays'],
      ['IT-ORD-019', 'verifies'],
      ['SCR-ORD-009', 'references'],
    ]) {
      assert.ok(rows.some((row) => row.startsWith(node) && row.includes(verb) && row.endsWith('-> GID-402')), node);
    }
    const lines = results.split('\n');
    const batch = lines.find((line) => line.includes('B-ORD-02'));
    assert.ok(batch);
    assert.doesNotMatch(batch, /SPEC-IT-019|IT-ORD-019/);
    assert.match(results, /SCR-ORD-003.*SPEC-UI-003/);
    assert.match(results, /IT-ORD-019.*SPEC-IT-019/);
    assert.match(results, /SCR-ORD-009.*unverified/i);
  });

  it('validates all project case studies, frontmatter, seoDescription, images, and diagram variants', () => {
    const projects = readMdxFiles(PROJECTS_DIR);
    assert.ok(projects.length > 0, 'Expected at least one project MDX file');

    const diagramSource = fs.readFileSync(DIAGRAM_CONFIG_FILE, 'utf8');
    const projectSlugs = new Set(projects.map((p) => p.slug));
    const articleSlugs = new Set(readMdxFiles(ARTICLES_DIR).map((a) => a.slug));
    const orders = new Set();

    for (const { file, data, content } of projects) {
      const parsed = projectFrontmatterSchema.safeParse(data);
      assert.equal(
        parsed.success,
        true,
        `${file}: frontmatter failed strict Zod schema: ${
          parsed.success
            ? ''
            : parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
        }`
      );
      if (file === 'reactivities.mdx') {
        assert.doesNotMatch(
          content,
          /cursor pagination/i,
          'reactivities.mdx must not claim cursor pagination (GetActivityList returns ToListAsync)'
        );
      }
      assert.ok(!orders.has(parsed.data.order), `${file}: duplicate project order ${parsed.data.order}`);
      orders.add(parsed.data.order);

      assertPublicAssetExists(parsed.data.coverImage, `${file} coverImage`);
      if (parsed.data.heroImage) {
        assertPublicAssetExists(parsed.data.heroImage, `${file} heroImage`);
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
      const parsed = articleFrontmatterSchema.safeParse(data);
      assert.equal(
        parsed.success,
        true,
        `${file}: frontmatter failed strict Zod schema: ${
          parsed.success
            ? ''
            : parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
        }`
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

  it('enforces strict schema rejections for calendar typos, out-of-order dates, and unknown frontmatter keys', () => {
    assert.deepEqual(FRONTMATTER_DISCIPLINES, PROJECT_DISCIPLINES);
    assert.equal(isValidIsoCalendarDate('2026-02-30'), false);
    assert.equal(isValidIsoCalendarDate('2026-10-15'), true);

    const invalidDate = articleFrontmatterSchema.safeParse({
      title: 'Valid Engineering Note Title',
      summary: 'A valid summary describing the system architecture.',
      seoDescription: 'A valid concise SEO description for this test note.',
      publishedAt: '2026-02-30',
      tags: ['Testing'],
    });
    assert.equal(invalidDate.success, false);

    const reversedDates = articleFrontmatterSchema.safeParse({
      title: 'Valid Engineering Note Title',
      summary: 'A valid summary describing the system architecture.',
      seoDescription: 'A valid concise SEO description for this test note.',
      publishedAt: '2026-10-15',
      updatedAt: '2026-10-01',
      tags: ['Testing'],
    });
    assert.equal(reversedDates.success, false);

    const unknownTypoKey = articleFrontmatterSchema.safeParse({
      title: 'Valid Engineering Note Title',
      summary: 'A valid summary describing the system architecture.',
      seoDescription: 'A valid concise SEO description for this test note.',
      publishedAt: '2026-10-15',
      udpatedAt: '2026-12-26',
      tags: ['Testing'],
    });
    assert.equal(unknownTypoKey.success, false);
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

describe('CSP reporting boundaries', () => {
  const local = 'http://127.0.0.1:3105';
  const production = 'https://thuannd.cv';
  const preview = 'https://build-id.vercel.app';
  const flags = { CSP_REPORT_ONLY: '1', CSP_REPORT_ORIGIN: local };
  const prod = { ...flags, VERCEL_ENV: 'production', NEXT_PUBLIC_SITE_URL: production };
  const branch = { ...flags, VERCEL_ENV: 'preview', VERCEL_URL: 'build-id.vercel.app' };

  it('fails closed for missing, cross-environment and malformed destinations', () => {
    assert.deepEqual(reportOnlyHeaders(reportingOrigin({})), []);
    assert.equal(reportingOrigin(flags), local);
    assert.equal(reportingOrigin({ ...prod, CSP_REPORT_ORIGIN: production }), production);
    assert.equal(reportingOrigin({ ...branch, CSP_REPORT_ORIGIN: preview }), preview);
    for (const env of [prod, branch, { CSP_REPORT_ONLY: '1' },
      { ...flags, PLAYWRIGHT_PORT: '4242' }, { ...flags, CSP_REPORT_ORIGIN: production },
      { ...branch, CSP_REPORT_ORIGIN: production }, { ...branch, VERCEL_URL: undefined },
      { ...prod, CSP_REPORT_ORIGIN: production, NEXT_PUBLIC_SITE_URL: preview },
      { ...prod, CSP_REPORT_ORIGIN: production + '/path' },
      { ...prod, CSP_REPORT_ORIGIN: production + '.example.org' }]) {
      assert.throws(() => reportingOrigin(env));
    }
  });

  const secret = 'private-test-marker';
  const report = { type: 'csp-violation', url: local + '/contact?q=' + secret,
    body: { blockedURL: 'https://example.org/' + secret, disposition: 'report',
      effectiveDirective: 'script-src-elem', referrer: secret, sample: secret, sourceFile: secret } };
  function streamed(...chunks) {
    const body = new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
        controller.close();
      },
    });
    return new Request(local, { body, duplex: 'half', method: 'POST', headers: {
      'content-type': 'application/reports+json', cookie: secret, 'x-forwarded-for': secret,
    } });
  }

  it('passes only aggregated allowlisted labels to the logger', async () => {
    const records = [];
    const status = await receiveReports(streamed(JSON.stringify([report, report])), local,
      counts => records.push(counts));
    assert.equal(status, 204);
    assert.deepEqual(records, [{ 'script-src-elem/external/report': 2 }]);
    assert.ok(!JSON.stringify(records).includes(secret));
    for (const body of [{ disposition: 'enforce' }, { effectiveDirective: secret },
      { blockedURL: {} }, { blockedURL: secret }]) {
      const invalid = { ...report, body: { ...report.body, ...body } };
      assert.equal(await receiveReports(streamed(JSON.stringify([report, invalid])), local, assert.fail), 400);
    }
  });

  it('bounds streamed bytes with no Content-Length and does not read when off', async () => {
    const raw = JSON.stringify([report]);
    const request = streamed(raw, ' '.repeat(16384 - raw.length), 'x');
    assert.equal(request.headers.get('content-length'), null);
    assert.equal(await receiveReports(request, '', assert.fail), 404);
    assert.equal(request.bodyUsed, false);
    assert.equal(await receiveReports(request, local, assert.fail), 413);
    assert.equal(await receiveReports(streamed('ả'.repeat(6000)), local, assert.fail), 413);
    assert.equal(await receiveReports(streamed(raw.slice(0, 7), raw.slice(7)), local, () => {}), 204);
  });
});

describe('GraphRAG preview', () => {
  it('opts in by slug, leaving all other posters and unknown projects alone', () => {
    assert.equal(previewFor('hybrid-graphrag-agent-platform').kind, 'laptop');
    for (const slug of ['glasses-ecommerce', 'reactivities', 'study-hub', 'unknown']) {
      assert.deepEqual(previewFor(slug), { kind: 'static' });
    }
  });

  it('loads the local GLB directly with the screen attached to the hinge, not the keyboard', async () => {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const model = previewFor('hybrid-graphrag-agent-platform').model;
    const bytes = fs.readFileSync(path.join(PUBLIC_DIR, model));
    assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
    assert.equal(bytes.readUInt32LE(4), 2);
    assert.equal(bytes.readUInt32LE(8), bytes.length);
    const doc = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
    assert.ok(!doc.extensionsUsed?.includes('KHR_draco_mesh_compression'));
    assert.ok(doc.buffers.every(buffer => !buffer.uri));
    assert.ok(!doc.images?.length);
    const { scene } = await new GLTFLoader().parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), ''
    );
    const frame = scene.getObjectByName('Frame');
    const screen = scene.getObjectByName('Screen');
    assert.equal(screen.parent, frame);
    assert.equal(frame.parent, scene);
    assert.equal(scene.getObjectByName('Keyboard').parent, scene);
    assert.ok(screen.geometry.getAttribute('uv').count > 0);
    assert.ok(screen.geometry.getAttribute('normal').count > 0);
    assert.ok(Math.abs(frame.position.y + 0.62) < 0.001);
  });

  it('opens monotonically from closed to rest and stops pointer interpolation', () => {
    assert.equal(lidAngle(0), Math.PI / 2);
    for (let step = 1; step <= 150; step++) {
      const angle = lidAngle(step / 120);
      assert.ok(angle >= 0 && angle < lidAngle((step - 1) / 120));
    }
    assert.equal(lidAngle(1.25), 0);
    assert.equal(lidAngle(60), 0);
    assert.equal(approach(0.08, 0, 1), 0);
  });

  it('reserves at most two previews and preempts a hidden card before starting a visible one', () => {
    const reserve = createPreviewPool();
    const events = [];
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(name =>
      reserve(granted => events.push((granted ? '+' : '-') + name))
    );
    a(true, false);
    b(true, true);
    c(true, false);
    d(true, false);
    assert.deepEqual(events, ['+a', '+b']);
    c(true, true);
    c(true, true);
    d(true, true);
    assert.deepEqual(events.slice(2), ['-a', '+c']);
    b(false, false);
    c(false, false);
    a(false, false);
    d(false, false);
    assert.deepEqual(events.slice(4), ['-b', '+d', '-c', '+a', '-a', '-d']);
  });

  it('isolates model buffers and evicts the oldest of three validated models', async t => {
    const cache = createModelCache();
    const signal = new AbortController().signal;
    const request = t.mock.method(globalThis, 'fetch', async () => new Response('new'));
    cache.remember('a', Uint8Array.of(42).buffer);
    cache.remember('b', Uint8Array.of(99).buffer);
    const first = await cache.read('a', signal);
    structuredClone(first, { transfer: [first] });
    assert.deepEqual(new Uint8Array(await cache.read('a', signal)), Uint8Array.of(42));
    cache.remember('c', Uint8Array.of(7).buffer);
    assert.deepEqual(new Uint8Array(await cache.read('b', signal)), Uint8Array.of(99));
    assert.equal(request.mock.callCount(), 0);
    assert.equal(new TextDecoder().decode(await cache.read('a', signal)), 'new');
    assert.equal(request.mock.callCount(), 1);
  });

  it('never remembers rejected, aborted or unvalidated model downloads', async t => {
    const cache = createModelCache();
    const signal = new AbortController().signal;
    const request = t.mock.method(globalThis, 'fetch', async () => new Response('glb'));
    request.mock.mockImplementationOnce(async () => new Response(null, { status: 404 }));
    await assert.rejects(cache.read('a', signal), /Model unavailable/);
    await assert.rejects(cache.read('a', AbortSignal.abort()), { name: 'AbortError' });
    await cache.read('a', signal);
    await cache.read('a', signal);
    assert.equal(request.mock.callCount(), 3);
  });

  it('preserves tilt across frame rates and comes to an exact stop after pointer leave', () => {
    const sample = (fps) => {
      const step = tiltAxis();
      let position;
      for (let i = 0; i < fps; i++) position = step(0.08, 1 / fps);
      assert.ok(position > 0 && position < Math.PI / 36);
      assert.equal(step(0, 4), 0);
      return position;
    };
    assert.ok(Math.abs(sample(30) - sample(120)) < 1e-10);
  });
});
