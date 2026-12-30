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
import { approach, clampElapsedSeconds, lidAngle } from '../src/components/three/devices/device-motion.ts';
import { phoneOffset, tiltAxis } from '../src/components/three/devices/device-motion.ts';
import {
  DEVICE_CAMERA_FOV,
  fitDeviceBoundsToCamera,
  LAPTOP_CAMERA_Z,
  LAPTOP_REST_ROTATION,
  LAPTOP_REST_Y,
  MAX_TILT_X,
  MAX_TILT_Y,
  PHONE_LAYOUT,
  PHONES_CAMERA_Z,
  projectBoundsRect,
  sampleObjectEnvelope,
} from '../src/components/three/devices/device-framing.ts';
import { createModelCache, createPreviewPool } from '../src/components/three/devices/device-resources.ts';
import {
  inspectStoredTheme,
  isEffectivePalette,
  isValidThemeChoice,
  removeInvalidThemeClass,
  resolveEffectivePalette,
  sanitizeBootstrappedThemeAttr,
  sanitizeStoredTheme,
  sanitizeThemeBootstrap,
} from '../src/lib/theme.ts';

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
    assert.deepEqual(previewFor('glasses-ecommerce'), {
      kind: 'phones',
      model: '/models/portfolio/iphone-11.glb',
      screens: ['/images/devices/glasses-product.webp', '/images/devices/glasses-lenses.webp'],
    });
    assert.deepEqual(previewFor('reactivities'), { kind: 'laptop', model: '/models/portfolio/macbook-pro.glb' });
    assert.deepEqual(previewFor('study-hub'), { kind: 'scorecard' });
    for (const slug of ['glasses', 'reactivities-2', 'studyhub', 'unknown', 'constructor']) {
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

  it('deduplicates concurrent fetches per URL with isolated buffers while separating distinct URLs', async t => {
    const cache = createModelCache();
    const gates = new Map();
    const request = t.mock.method(globalThis, 'fetch', async (url) => {
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      gates.set(url, release);
      await gate;
      return new Response(url === 'a' ? Uint8Array.of(10, 20, 30) : Uint8Array.of(77, 88));
    });
    const s1 = new AbortController().signal;
    const s2 = new AbortController().signal;
    const s3 = new AbortController().signal;
    const p1 = cache.read('a', s1);
    const p2 = cache.read('a', s2);
    const p3 = cache.read('b', s3);
    assert.equal(request.mock.callCount(), 2);
    gates.get('a')();
    gates.get('b')();
    const [b1, b2, b3] = await Promise.all([p1, p2, p3]);
    new Uint8Array(b1)[0] = 255;
    assert.deepEqual(new Uint8Array(b2), Uint8Array.of(10, 20, 30));
    assert.deepEqual(new Uint8Array(b3), Uint8Array.of(77, 88));
    // Unvalidated concurrent reads still must not auto-populate the model cache.
    const next = cache.read('a', s1);
    assert.equal(request.mock.callCount(), 3);
    gates.get('a')();
    await next;
  });

  it('handles partial and full caller aborts in both orders without breaking subsequent fetches', async t => {
    const cache = createModelCache();
    const calls = [];
    const request = t.mock.method(globalThis, 'fetch', async (_url, init) => {
      const entry = { signal: init.signal, release: null };
      const gate = new Promise((resolve, reject) => {
        entry.release = resolve;
        init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })), { once: true });
      });
      calls.push(entry);
      await gate;
      return new Response(Uint8Array.of(1, 2, 3));
    });

    // Case 1: first caller aborts, second caller still succeeds on the same fetch.
    const c1 = new AbortController();
    const c2 = new AbortController();
    const p1 = cache.read('a', c1.signal);
    const p2 = cache.read('a', c2.signal);
    assert.equal(calls.length, 1);
    c1.abort();
    await assert.rejects(p1, { name: 'AbortError' });
    assert.equal(calls[0].signal.aborted, false);
    calls[0].release();
    assert.deepEqual(new Uint8Array(await p2), Uint8Array.of(1, 2, 3));

    // Case 2: both callers abort in order and reverse order, aborting underlying fetch.
    for (const reverse of [false, true]) {
      const first = new AbortController();
      const second = new AbortController();
      const r1 = cache.read('a', first.signal);
      const r2 = cache.read('a', second.signal);
      const underlying = calls.at(-1);
      if (reverse) {
        second.abort();
        await assert.rejects(r2, { name: 'AbortError' });
        assert.equal(underlying.signal.aborted, false);
        first.abort();
        await assert.rejects(r1, { name: 'AbortError' });
      } else {
        first.abort();
        await assert.rejects(r1, { name: 'AbortError' });
        assert.equal(underlying.signal.aborted, false);
        second.abort();
        await assert.rejects(r2, { name: 'AbortError' });
      }
      assert.equal(underlying.signal.aborted, true);
    }

    // Case 3: late completion of an abandoned fetch must not evict a newer pending fetch for the same URL.
    let staleResolve;
    let markStaleBodyRead;
    const staleBodyRead = new Promise(resolve => { markStaleBodyRead = resolve; });
    request.mock.mockImplementationOnce(() => new Promise(resolve => {
      staleResolve = () => {
        const res = new Response(Uint8Array.of(9));
        const readBuffer = res.arrayBuffer.bind(res);
        res.arrayBuffer = async () => {
          const buf = await readBuffer();
          markStaleBodyRead();
          return buf;
        };
        resolve(res);
      };
    }));
    const staleCtrl = new AbortController();
    const staleRead = cache.read('late', staleCtrl.signal);
    staleCtrl.abort();
    await assert.rejects(staleRead, { name: 'AbortError' });

    const freshRead = cache.read('late', new AbortController().signal);
    const freshCall = calls.at(-1);
    staleResolve();
    await staleBodyRead;
    await new Promise(resolve => setImmediate(resolve));
    const joinedRead = cache.read('late', new AbortController().signal);
    assert.equal(calls.at(-1), freshCall);
    freshCall.release();
    assert.deepEqual(new Uint8Array(await freshRead), Uint8Array.of(1, 2, 3));
    assert.deepEqual(new Uint8Array(await joinedRead), Uint8Array.of(1, 2, 3));
  });

  it('rejects concurrent 404 waiters cleanly with zero unhandledRejection and allows clean retry', async t => {
    const unhandled = [];
    const onUnhandled = reason => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      const cache = createModelCache();
      let releaseFail;
      const failGate = new Promise(resolve => { releaseFail = resolve; });
      const request = t.mock.method(globalThis, 'fetch', async () => new Response(Uint8Array.of(5, 6)));
      request.mock.mockImplementationOnce(async () => {
        await failGate;
        return new Response(null, { status: 404 });
      });

      const s1 = new AbortController().signal;
      const s2 = new AbortController().signal;
      const p1 = cache.read('missing', s1);
      const p2 = cache.read('missing', s2);
      assert.equal(request.mock.callCount(), 1);
      releaseFail();
      await assert.rejects(p1, /Model unavailable/);
      await assert.rejects(p2, /Model unavailable/);

      await new Promise(resolve => setTimeout(resolve, 20));
      assert.deepEqual(unhandled, []);

      const recovered = await cache.read('missing', s1);
      assert.equal(request.mock.callCount(), 2);
      assert.deepEqual(new Uint8Array(recovered), Uint8Array.of(5, 6));
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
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

describe('Glasses and Study-Hub assets', () => {
  it('ships a self-contained phone with the expected portrait screen geometry', async () => {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const bytes = fs.readFileSync(path.join(PUBLIC_DIR, previewFor('glasses-ecommerce').model));
    assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
    assert.equal(bytes.readUInt32LE(4), 2);
    assert.equal(bytes.readUInt32LE(8), bytes.length);
    assert.equal(bytes.toString('ascii', 16, 20), 'JSON');
    const doc = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
    assert.ok(!doc.extensionsUsed?.includes('KHR_draco_mesh_compression'));
    assert.ok(doc.buffers.every(buffer => !buffer.uri));
    assert.ok(!doc.images?.length);
    const { scene } = await new GLTFLoader().parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), ''
    );
    assert.equal(scene.getObjectByName('Frame').isMesh, true);
    const mesh = scene.getObjectByName('Screen');
    assert.equal(mesh.parent, scene);
    const { geometry } = mesh;
    assert.equal(geometry.attributes.uv.count, geometry.attributes.position.count);
    assert.equal(geometry.attributes.normal.count, geometry.attributes.position.count);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    assert.ok(Math.abs((max.z - min.z) / (max.y - min.y) - 390 / 844) < 0.002);
  });

  it('keeps both approved screen captures at native dimensions in the correct order', async () => {
    const { default: sharp } = await import('sharp');
    const { createHash } = await import('node:crypto');
    const expected = [
      '84a359a911dc22b285fe922b10a6377aa5cff88ff19cc42487babe2c5846a27a',
      '41f4a4443119dc7972cef8df8c1f9d714c25834267287c0520762ec3d50eff9b',
    ];
    for (const [i, url] of previewFor('glasses-ecommerce').screens.entries()) {
      const file = fs.readFileSync(path.join(PUBLIC_DIR, url));
      assert.equal(createHash('sha256').update(file).digest('hex'), expected[i]);
      const { width, height, format } = await sharp(file).metadata();
      assert.deepEqual([width, height, format], [780, 1688, 'webp']);
    }
    const score = await sharp(path.join(PUBLIC_DIR, 'images/studyhub-grading.png')).metadata();
    assert.deepEqual([score.width, score.height, score.format], [1200, 630, 'png']);
  });

  it('delays the second phone, moves upwards monotonically and comes to rest', () => {
    assert.equal(phoneOffset(-0.3), -1);
    assert.equal(phoneOffset(0), -1);
    assert.ok(phoneOffset(0.3) > phoneOffset(0));
    for (let frame = 1; frame <= 198; frame++) {
      const y = phoneOffset(frame / 120);
      assert.ok(y <= 0 && y > phoneOffset((frame - 1) / 120));
    }
    assert.equal(phoneOffset(1.65), 0);
    assert.equal(phoneOffset(60), 0);
  });

  it('clamps non-positive frame timestamps and keeps motion stable after long background pauses', () => {
    assert.equal(clampElapsedSeconds(100, 0), 0);
    assert.equal(clampElapsedSeconds(100, 100), 0);
    assert.equal(clampElapsedSeconds(80, 100), 0);
    assert.equal(clampElapsedSeconds(116, 100), 0.016);
    const resumed = clampElapsedSeconds(5100, 100);
    assert.equal(resumed, 5);
    const step = tiltAxis();
    const settled = step(0.08, resumed);
    assert.equal(Number.isFinite(settled), true);
    assert.equal(settled, 0.08);
    assert.equal(lidAngle(resumed), 0);
  });

  it('fits every real macbook-pro.glb and iphone-11.glb vertex without clipping across poses, tilts, and aspects', async () => {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const { Group, Mesh, Vector3 } = await import('three');

    const loadGlb = async (relPath) => {
      const bytes = fs.readFileSync(path.join(PUBLIC_DIR, relPath));
      const { scene } = await new GLTFLoader().parseAsync(
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
        ''
      );
      return scene;
    };

    const collectAllWorldVertices = (root) => {
      const pts = [];
      const tmp = new Vector3();
      root.updateMatrixWorld(true);
      root.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        const pos = node.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          tmp.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld);
          pts.push([tmp.x, tmp.y, tmp.z]);
        }
      });
      return pts;
    };

    // 1. Laptop across 12:10 mobile, 12:10 desktop, 106% & 120% expanded canvas ratios
    const laptop = await loadGlb(previewFor('hybrid-graphrag-agent-platform').model);
    const frame = laptop.getObjectByName('Frame');
    const hinge = frame.rotation.x;
    laptop.position.y = LAPTOP_REST_Y;
    const laptopPose = (seconds, tx, ty) => {
      const angle = lidAngle(seconds);
      frame.rotation.x = hinge + angle;
      laptop.rotation.set(LAPTOP_REST_ROTATION.x + tx, LAPTOP_REST_ROTATION.y + ty, 0);
      return angle !== 0;
    };
    const laptopEnvelope = sampleObjectEnvelope(laptop, laptopPose);
    for (const aspect of [12 / 10, (12 / 10) * 1.06, (12 / 10) * 1.2, 16 / 10]) {
      const zoom = fitDeviceBoundsToCamera({
        points: laptopEnvelope,
        fovDeg: DEVICE_CAMERA_FOV,
        aspect,
        cameraZ: LAPTOP_CAMERA_Z,
        margin: 0.05,
      });
      const cam = { fovDeg: DEVICE_CAMERA_FOV, aspect, cameraZ: LAPTOP_CAMERA_Z, zoom };
      for (const s of [0, 0.25, 0.55, 2]) {
        for (const tx of [-MAX_TILT_X, 0, MAX_TILT_X]) {
          for (const ty of [-MAX_TILT_Y, 0, MAX_TILT_Y]) {
            laptopPose(s, tx, ty);
            const rect = projectBoundsRect(collectAllWorldVertices(laptop), cam);
            assert.ok(rect.minU >= 0.04, `laptop aspect=${aspect} s=${s} minU=${rect.minU}`);
            assert.ok(rect.maxU <= 0.96, `laptop aspect=${aspect} s=${s} maxU=${rect.maxU}`);
            assert.ok(rect.minV >= 0.04, `laptop aspect=${aspect} s=${s} minV=${rect.minV}`);
            assert.ok(rect.maxV <= 0.96, `laptop aspect=${aspect} s=${s} maxV=${rect.maxV}`);
          }
        }
      }
    }

    // 2. Dual iPhones across 4:5 mobile and 7:9 desktop: 0% vertex clipping & 0% screen overlap
    const product = await loadGlb(previewFor('glasses-ecommerce').model);
    const lenses = product.clone(true);
    const phones = new Group();
    phones.add(product, lenses);
    const { left, right, travel } = PHONE_LAYOUT;
    product.rotation.set(left.rx, left.ry, left.rz);
    lenses.rotation.set(right.rx, right.ry, right.rz);
    const phonesPose = (seconds, tx, ty) => {
      const first = phoneOffset(seconds);
      const second = phoneOffset(seconds - 0.3);
      product.position.set(left.x, left.y + first * travel, left.z);
      lenses.position.set(right.x, right.y + second * travel, right.z);
      phones.rotation.set(tx, ty, 0);
      return second !== 0;
    };
    const phonesEnvelope = sampleObjectEnvelope(phones, phonesPose);
    for (const aspect of [4 / 5, 7 / 9]) {
      const zoom = fitDeviceBoundsToCamera({
        points: phonesEnvelope,
        fovDeg: DEVICE_CAMERA_FOV,
        aspect,
        cameraZ: PHONES_CAMERA_Z,
        margin: 0.05,
      });
      const cam = { fovDeg: DEVICE_CAMERA_FOV, aspect, cameraZ: PHONES_CAMERA_Z, zoom };
      for (const s of [0, 0.25, 0.55, 2]) {
        for (const tx of [-MAX_TILT_X, 0, MAX_TILT_X]) {
          for (const ty of [-MAX_TILT_Y, 0, MAX_TILT_Y]) {
            phonesPose(s, tx, ty);
            const rect = projectBoundsRect(collectAllWorldVertices(phones), cam);
            assert.ok(rect.minU >= 0.04, `phones aspect=${aspect} s=${s} minU=${rect.minU}`);
            assert.ok(rect.maxU <= 0.96, `phones aspect=${aspect} s=${s} maxU=${rect.maxU}`);
            assert.ok(rect.minV >= 0.04, `phones aspect=${aspect} s=${s} minV=${rect.minV}`);
            assert.ok(rect.maxV <= 0.96, `phones aspect=${aspect} s=${s} maxV=${rect.maxV}`);
          }
        }
      }
      // Verify 0% horizontal overlap between left & right Screen projections at rest
      phonesPose(2, 0, 0);
      phones.updateMatrixWorld(true);
      const leftScreenRect = projectBoundsRect(
        collectAllWorldVertices(product.getObjectByName('Screen')),
        cam
      );
      const rightScreenRect = projectBoundsRect(
        collectAllWorldVertices(lenses.getObjectByName('Screen')),
        cam
      );
      assert.ok(
        leftScreenRect.maxU < rightScreenRect.minU,
        `phone screens overlapped at aspect=${aspect}: left.maxU=${leftScreenRect.maxU} >= right.minU=${rightScreenRect.minU}`
      );
    }
  });
});

describe('Theme choice validation and palette resolution', () => {
  it('validates stored theme values and resolves effective palette safely for corrupted states', () => {
    for (const valid of ['system', 'light', 'dark']) {
      assert.equal(isValidThemeChoice(valid), true);
    }
    for (const invalid of ['sepia', 'auto', 'foo bar', '', null, undefined]) {
      assert.equal(isValidThemeChoice(invalid), false);
    }
    assert.equal(resolveEffectivePalette('dark', 'light'), 'dark');
    assert.equal(resolveEffectivePalette('light', 'dark'), 'light');
    assert.equal(resolveEffectivePalette('sepia', 'dark'), 'dark');
    assert.equal(resolveEffectivePalette('sepia', 'light'), 'light');
    assert.equal(resolveEffectivePalette('auto', 'dark'), 'dark');
    assert.equal(resolveEffectivePalette('foo bar', 'dark'), 'dark');
    assert.equal(resolveEffectivePalette('', 'dark'), 'dark');
    assert.equal(resolveEffectivePalette(undefined, 'dark'), 'dark');
    assert.equal(resolveEffectivePalette(undefined, 'light'), 'light');
    assert.equal(resolveEffectivePalette(undefined, undefined), 'light');
  });

  it('sanitizes invalid storage values and removes only the exact single-token corrupted html class', () => {
    const classes = new Set(['hidden', 'custom-ext']);
    const store = new Map([['theme', 'hidden']]);
    const prevWindow = globalThis.window;
    const prevDocument = globalThis.document;
    globalThis.document = {
      documentElement: {
        classList: {
          contains: (c) => classes.has(c),
          remove: (c) => {
            if (!c || /\s/.test(c)) throw new Error('InvalidCharacterError');
            classes.delete(c);
          },
        },
      },
    };
    globalThis.window = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        removeItem: (k) => { store.delete(k); },
      },
    };
    try {
      assert.deepEqual(inspectStoredTheme(), { kind: 'invalid', raw: 'hidden' });
      assert.equal(sanitizeStoredTheme(), true);
      assert.equal(store.has('theme'), false);
      assert.equal(classes.has('hidden'), false);
      assert.equal(classes.has('custom-ext'), true);
      assert.deepEqual(inspectStoredTheme(), { kind: 'missing' });

      // Never remove valid theme tokens or throw on whitespace tokens.
      classes.add('dark');
      assert.equal(removeInvalidThemeClass('dark'), false);
      assert.equal(classes.has('dark'), true);
      assert.equal(removeInvalidThemeClass('foo bar'), false);
      assert.equal(removeInvalidThemeClass(''), false);

      // Valid stored value stays untouched.
      store.set('theme', 'light');
      assert.deepEqual(inspectStoredTheme(), { kind: 'valid', value: 'light' });
      assert.equal(sanitizeStoredTheme(), false);

      // Blocked storage reports 'blocked' and fails silently on sanitize.
      globalThis.window = {
        localStorage: {
          getItem: () => { throw new Error('SecurityError'); },
          removeItem: () => { throw new Error('SecurityError'); },
        },
      };
      assert.deepEqual(inspectStoredTheme(), { kind: 'blocked' });
      assert.equal(sanitizeStoredTheme(), false);
    } finally {
      if (prevWindow === undefined) delete globalThis.window;
      else globalThis.window = prevWindow;
      if (prevDocument === undefined) delete globalThis.document;
      else globalThis.document = prevDocument;
    }
  });

  it('cleans invalid bootstrapped data-theme class even when localStorage already holds a valid theme', () => {
    assert.equal(isEffectivePalette('light'), true);
    assert.equal(isEffectivePalette('dark'), true);
    assert.equal(isEffectivePalette('system'), false);
    assert.equal(isEffectivePalette('hidden'), false);

    const classes = new Set(['hidden', 'custom-ext']);
    const attrs = new Map([['data-theme', 'hidden']]);
    const store = new Map([['theme', 'light']]);
    const prevWindow = globalThis.window;
    const prevDocument = globalThis.document;
    globalThis.document = {
      documentElement: {
        classList: {
          contains: (c) => classes.has(c),
          remove: (c) => {
            if (!c || /\s/.test(c)) throw new Error('InvalidCharacterError');
            classes.delete(c);
          },
        },
        getAttribute: (name) => (attrs.has(name) ? attrs.get(name) : null),
        removeAttribute: (name) => { attrs.delete(name); },
      },
    };
    globalThis.window = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        removeItem: (k) => { store.delete(k); },
      },
    };
    try {
      // Storage is already valid ('light'), yet bootstrap attribute still carries 'hidden'.
      assert.equal(sanitizeStoredTheme(), false);
      assert.equal(sanitizeBootstrappedThemeAttr(), true);
      assert.equal(classes.has('hidden'), false);
      assert.equal(classes.has('custom-ext'), true);
      assert.equal(attrs.has('data-theme'), false);
      assert.equal(store.get('theme'), 'light');

      // Valid palette attribute is never stripped.
      classes.add('light');
      attrs.set('data-theme', 'light');
      assert.equal(sanitizeThemeBootstrap(), false);
      assert.equal(classes.has('light'), true);
      assert.equal(attrs.get('data-theme'), 'light');

      // Combined bootstrap helper cleans both attr and storage when both are corrupted.
      classes.add('invisible');
      attrs.set('data-theme', 'invisible');
      store.set('theme', 'sepia');
      classes.add('sepia');
      assert.equal(sanitizeThemeBootstrap(), true);
      assert.equal(classes.has('invisible'), false);
      assert.equal(classes.has('sepia'), false);
      assert.equal(classes.has('custom-ext'), true);
      assert.equal(classes.has('light'), true);
      assert.equal(attrs.has('data-theme'), false);
      assert.equal(store.has('theme'), false);
    } finally {
      if (prevWindow === undefined) delete globalThis.window;
      else globalThis.window = prevWindow;
      if (prevDocument === undefined) delete globalThis.document;
      else globalThis.document = prevDocument;
    }
  });
});
