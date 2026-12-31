import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import matter from 'gray-matter';

const ROOT = process.cwd();
const BUILD_APP_DIR = path.join(ROOT, '.next', 'server', 'app');
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://thuannd.cv').replace(
  /\/$/,
  ''
);

function getSlugs(subdir) {
  return fs
    .readdirSync(path.join(ROOT, 'content', subdir))
    .filter((file) => file.endsWith('.mdx'))
    .map((file) => file.replace(/\.mdx$/, ''));
}

function readBuiltHtml(relHtmlPath) {
  const fullPath = path.join(BUILD_APP_DIR, relHtmlPath);
  assert.ok(
    fs.existsSync(fullPath),
    `Missing built HTML "${relHtmlPath}". Run "npm run build" before "npm run test:e2e".`
  );
  return fs.readFileSync(fullPath, 'utf8');
}

function parseJsonLdTypes(html, relHtmlPath) {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(match, `${relHtmlPath}: missing <script type="application/ld+json">`);
  const parsed = JSON.parse(match[1]);
  assert.equal(
    parsed['@context'],
    'https://schema.org',
    `${relHtmlPath}: JSON-LD @context must be https://schema.org`
  );
  const graph = Array.isArray(parsed['@graph']) ? parsed['@graph'] : [parsed];
  return { parsed, graph, types: graph.map((node) => node['@type']) };
}

describe('Compiled Next.js HTML verification (TOC, SEO, JSON-LD, SSR)', () => {
  const projectSlugs = getSlugs('projects');
  const articleSlugs = getSlugs('articles');

  it('matches 100% of Table of Contents anchor links to rendered h2/h3 heading IDs', () => {
    const pages = [
      ...projectSlugs.map((slug) => `projects/${slug}.html`),
      ...articleSlugs.map((slug) => `articles/${slug}.html`),
    ];

    let totalLinks = 0;
    for (const rel of pages) {
      const html = readBuiltHtml(rel);
      const tocMatch = html.match(/<aside aria-label="Table of contents"[\s\S]*?<\/aside>/);
      assert.ok(tocMatch, `${rel}: missing Table of contents aside`);

      const hrefs = [...tocMatch[0].matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
      assert.ok(hrefs.length > 0, `${rel}: Table of contents has zero links`);

      const headingIds = new Set(
        [...html.matchAll(/<h[23][^>]*\sid="([^"]+)"/g)].map((m) => m[1])
      );
      const broken = hrefs.filter((id) => !headingIds.has(id));
      assert.deepEqual(
        broken,
        [],
        `${rel}: broken TOC anchor(s) not matching any rendered heading ID: ${broken.join(', ')}`
      );

      // Also verify collapsible Mobile TOC (<details data-mobile-toc>) has 100% anchor parity
      const mobileTocMatch = html.match(/<details[^>]*data-mobile-toc[\s\S]*?<\/details>/);
      assert.ok(mobileTocMatch, `${rel}: missing collapsible MobileToc <details data-mobile-toc>`);
      const mobileHrefs = [...mobileTocMatch[0].matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
      assert.deepEqual(
        mobileHrefs,
        hrefs,
        `${rel}: MobileToc links must match desktop StickyToc heading anchors`
      );
      totalLinks += hrefs.length;
    }

    assert.ok(totalLinks > 0, 'Expected at least one verified TOC link');
  });

  it('emits self-referencing canonical, og:url, and og:image on every static route and none on 404', () => {
    const routeChecks = [
      ['index.html', SITE_URL],
      ['projects.html', `${SITE_URL}/projects`],
      ['articles.html', `${SITE_URL}/articles`],
      ['uses.html', `${SITE_URL}/uses`],
      ...projectSlugs.map((slug) => [`projects/${slug}.html`, `${SITE_URL}/projects/${slug}`]),
      ...articleSlugs.map((slug) => [`articles/${slug}.html`, `${SITE_URL}/articles/${slug}`]),
    ];

    for (const [rel, expectedUrl] of routeChecks) {
      const html = readBuiltHtml(rel);
      const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
      const ogUrl = html.match(/<meta property="og:url" content="([^"]+)"/)?.[1];
      const ogImage = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
      const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1] ?? '';

      assert.equal(canonical, expectedUrl, `${rel}: canonical mismatch`);
      assert.equal(ogUrl, expectedUrl, `${rel}: og:url mismatch`);
      assert.ok(
        ogImage && ogImage.startsWith(`${SITE_URL}/`),
        `${rel}: missing or invalid og:image (${ogImage})`
      );
      assert.ok(
        description.length >= 20 && description.length <= 165,
        `${rel}: meta description length ${description.length} outside 20–165 chars`
      );
    }

    const notFoundHtml = readBuiltHtml('_not-found.html');
    const notFoundCanonical = notFoundHtml.match(/<link rel="canonical" href="([^"]+)"/);
    assert.equal(
      notFoundCanonical,
      null,
      '_not-found.html must not inherit a canonical URL pointing to the homepage'
    );
    const notFoundTitle = notFoundHtml.match(/<title>([^<]+)<\/title>/)?.[1];
    assert.equal(
      notFoundTitle,
      'Page Not Found',
      '_not-found.html must emit its own "Page Not Found" title instead of inheriting the Home title'
    );
    assert.match(
      notFoundHtml,
      /<meta name="robots" content="[^"]*noindex/i,
      '_not-found.html must include robots noindex'
    );
  });

  it('renders the synthetic question, graph and review steps in order at the existing anchor', () => {
    const html = readBuiltHtml('projects/hybrid-graphrag-agent-platform.html');
    const id = '5-illustrative-end-to-end-traceability-walkthrough-synthetic-data';
    assert.ok(html.includes(`href="#${id}"`));
    const section = html.split(`<h3 id="${id}"`)[1]?.split('<h2')[0];
    assert.ok(section);
    const question = section.match(/<blockquote[\s\S]*?<\/blockquote>/)?.[0];
    assert.ok(question && section.indexOf(question) < section.indexOf('<pre'));
    assert.match(question, /HOLD[\s\S]*truncat/i);
    const [graph, conclusion] = section.split('</pre>');
    assert.match(graph.split('<pre')[1], /GID-402/);
    assert.match(conclusion, /SPEC-UI-003[\s\S]*SPEC-IT-019[\s\S]*unverified/i);
  });

  it('uses the Study-Hub grading illustration for Open Graph, Twitter and TechArticle', () => {
    const rel = 'projects/study-hub.html';
    const html = readBuiltHtml(rel);
    const { data } = matter(fs.readFileSync(path.join(ROOT, 'content/projects/study-hub.mdx'), 'utf8'));
    const meta = (key) =>
      html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]+)"`))?.[1];
    const url = SITE_URL + data.coverImage;
    assert.equal(meta('og:image'), url);
    assert.equal(meta('og:image:secure_url'), url);
    assert.equal(meta('twitter:image'), url);
    assert.equal(meta('og:image:alt'), data.coverAlt);
    assert.equal(meta('twitter:image:alt'), data.coverAlt);
    assert.match(data.coverAlt, /16.*20.*8.*10/);
    const png = fs.readFileSync(path.join(ROOT, 'public', data.coverImage));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(meta('og:image:type'), 'image/png');
    assert.equal(Number(meta('og:image:width')), png.readUInt32BE(16));
    assert.equal(Number(meta('og:image:height')), png.readUInt32BE(20));
    const article = parseJsonLdTypes(html, rel).graph.find((node) => node['@type'] === 'TechArticle');
    assert.deepEqual(article.image, [url]);
  });

  it('embeds valid Schema.org JSON-LD on homepage, case studies, and articles', () => {
    const homeHtml = readBuiltHtml('index.html');
    const homeLd = parseJsonLdTypes(homeHtml, 'index.html');
    assert.ok(homeLd.types.includes('Person'), 'index.html JSON-LD missing Person');
    assert.ok(homeLd.types.includes('WebSite'), 'index.html JSON-LD missing WebSite');

    const person = homeLd.graph.find((n) => n['@type'] === 'Person');
    assert.ok(
      Array.isArray(person.sameAs) && person.sameAs.length >= 2,
      'Person JSON-LD should link GitHub and LinkedIn in sameAs'
    );
    assert.equal(
      person.affiliation?.name,
      'FPT University HCM',
      'Person JSON-LD should use affiliation (current student) for FPT University HCM'
    );
    assert.equal(
      person.alumniOf,
      undefined,
      'Person JSON-LD must not claim alumniOf before graduation'
    );

    const sitemapXml = readBuiltHtml('sitemap.xml.body');
    const sitemapEntries = sitemapXml.match(/<url>[\s\S]*?<\/url>/g) ?? [];
    const getSitemapLastmod = (routePath) => {
      const targetLoc = `<loc>${SITE_URL}${routePath}</loc>`;
      const entry = sitemapEntries.find((item) => item.includes(targetLoc));
      assert.ok(entry, `sitemap.xml missing <url> entry for ${routePath}`);
      return entry.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1];
    };
    const decodeHtmlEntities = (value) =>
      value
        ?.replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#x27;|&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>');

    for (const slug of projectSlugs) {
      const rel = `projects/${slug}.html`;
      const html = readBuiltHtml(rel);
      const ld = parseJsonLdTypes(html, rel);
      assert.ok(ld.types.includes('TechArticle'), `${rel}: missing TechArticle JSON-LD`);
      assert.ok(ld.types.includes('BreadcrumbList'), `${rel}: missing BreadcrumbList JSON-LD`);

      const { data: fm } = matter(
        fs.readFileSync(path.join(ROOT, 'content', 'projects', `${slug}.mdx`), 'utf8')
      );
      if (fm.updatedAt) {
        const techArticle = ld.graph.find((n) => n['@type'] === 'TechArticle');
        const modifiedMeta = html.match(
          /<meta property="article:modified_time" content="([^"]+)"/
        )?.[1];
        assert.equal(
          modifiedMeta,
          fm.updatedAt,
          `${rel}: missing or mismatched article:modified_time meta tag`
        );
        assert.equal(
          techArticle.dateModified,
          fm.updatedAt,
          `${rel}: JSON-LD dateModified must match updatedAt`
        );
        assert.equal(
          getSitemapLastmod(`/projects/${slug}`),
          new Date(fm.updatedAt).toISOString(),
          `sitemap.xml lastmod for /projects/${slug} must match updatedAt ${fm.updatedAt}`
        );
      }
    }

    const defaultBrandAlt = 'Nguyen Duong Thuan — AI & Full-Stack Software Engineer Portfolio';

    for (const slug of articleSlugs) {
      const rel = `articles/${slug}.html`;
      const html = readBuiltHtml(rel);
      const ld = parseJsonLdTypes(html, rel);
      assert.ok(ld.types.includes('BlogPosting'), `${rel}: missing BlogPosting JSON-LD`);
      assert.ok(ld.types.includes('BreadcrumbList'), `${rel}: missing BreadcrumbList JSON-LD`);

      const { data: fm } = matter(
        fs.readFileSync(path.join(ROOT, 'content', 'articles', `${slug}.mdx`), 'utf8')
      );
      const blog = ld.graph.find((n) => n['@type'] === 'BlogPosting');
      const expectedModified = fm.updatedAt ?? fm.publishedAt;
      assert.equal(blog.datePublished, fm.publishedAt, `${rel}: JSON-LD datePublished mismatch`);
      assert.equal(blog.dateModified, expectedModified, `${rel}: JSON-LD dateModified must match updatedAt`);
      assert.equal(
        getSitemapLastmod(`/articles/${slug}`),
        new Date(expectedModified).toISOString(),
        `sitemap.xml lastmod for /articles/${slug} must match ${expectedModified}`
      );

      const ogAlt = decodeHtmlEntities(
        html.match(/<meta property="og:image:alt" content="([^"]+)"/)?.[1]
      );
      const twAlt = decodeHtmlEntities(
        html.match(/<meta name="twitter:image:alt" content="([^"]+)"/)?.[1]
      );
      assert.equal(
        ogAlt,
        defaultBrandAlt,
        `${rel}: shared og-cover-v2.jpg must use the brand cover alt instead of the article title`
      );
      assert.equal(
        twAlt,
        defaultBrandAlt,
        `${rel}: twitter:image:alt must match og:image:alt on shared brand cover`
      );

      if (fm.updatedAt) {
        const modifiedMeta = html.match(
          /<meta property="article:modified_time" content="([^"]+)"/
        )?.[1];
        assert.equal(
          modifiedMeta,
          fm.updatedAt,
          `${rel}: missing or mismatched article:modified_time meta tag`
        );
      }
      if (slug === 'react-agent-and-mcp-tool-engine') {
        assert.equal(blog.datePublished, '2026-10-15', `${rel}: expected post-FPT publishedAt`);
      }
    }
  });

  it('renders real engineering metrics and visible core Hero/project content in SSR HTML without opacity:0 traps', () => {
    const homeHtml = readBuiltHtml('index.html');
    for (const metric of ['8.3/10', '32+', '30+', '745/990']) {
      assert.ok(
        homeHtml.includes(metric),
        `index.html SSR output missing expected metric "${metric}"`
      );
    }

    for (const coreText of ['Software Engineer', 'View Selected Work', 'View CV']) {
      assert.ok(
        homeHtml.includes(coreText),
        `index.html SSR output missing core Hero text "${coreText}"`
      );
    }

    assert.doesNotMatch(
      homeHtml,
      /<(h1|article|section)[^>]*style="[^"]*opacity:\s*0/i,
      'index.html SSR must not hide core Hero/section/project elements at opacity:0 when JS is disabled'
    );

    const projectsHtml = readBuiltHtml('projects.html');
    assert.doesNotMatch(
      projectsHtml,
      /<article[^>]*style="[^"]*opacity:\s*0/i,
      'projects.html SSR must not hide project cards at opacity:0 when JS is disabled'
    );

    const graphragHtml = readBuiltHtml('projects/hybrid-graphrag-agent-platform.html');
    assert.match(
      graphragHtml,
      /<svg[^>]*role="group"/i,
      'Architecture diagram SVG should use role="group" instead of role="img" so nested button nodes remain accessible'
    );
    assert.match(
      graphragHtml,
      /<noscript>[\s\S]*Architecture Components/i,
      'Architecture diagram must include a <noscript> component fallback'
    );
  });
});

function decoded(text) {
  return text.replaceAll('&quot;', '"').replaceAll('&#x27;', "'").replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>').replaceAll('&amp;', '&');
}

function uniqueMeta(html, key) {
  const values = [...html.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]*)"/g)]
    .filter(m => m[1] === key);
  assert.equal(values.length, 1, key);
  return decoded(values[0][2]);
}

describe('Production SEO and image configuration', () => {
  it('keeps SVG optimization off and both raster formats enabled', () => {
    const { config } = JSON.parse(fs.readFileSync('.next/required-server-files.json', 'utf8'));
    assert.equal(config.images.dangerouslyAllowSVG, false);
    assert.deepEqual(config.images.formats, ['image/avif', 'image/webp']);
  });

  for (const slug of getSlugs('projects')) {
    it('matches PNG bytes, alt, social URLs and linked data for ' + slug, () => {
      const { data } = matter(fs.readFileSync('content/projects/' + slug + '.mdx', 'utf8'));
      const bytes = fs.readFileSync('public' + data.coverImage);
      assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
      assert.equal(bytes.toString('ascii', 12, 16), 'IHDR');
      const rel = 'projects/' + slug + '.html';
      const html = readBuiltHtml(rel);
      const keys = [...html.matchAll(/<meta property="(og:image[^"]*)"/g)].map(m => m[1]);
      assert.deepEqual(keys, ['og:image', 'og:image:secure_url', 'og:image:width',
        'og:image:height', 'og:image:type', 'og:image:alt']);
      const url = SITE_URL + data.coverImage;
      for (const key of ['og:image', 'og:image:secure_url', 'twitter:image']) {
        assert.equal(uniqueMeta(html, key), url);
      }
      for (const key of ['og:image:alt', 'twitter:image:alt']) {
        assert.equal(uniqueMeta(html, key), data.coverAlt);
      }
      assert.equal(uniqueMeta(html, 'og:image:type'), 'image/png');
      assert.equal(uniqueMeta(html, 'og:image:width'), String(bytes.readUInt32BE(16)));
      assert.equal(uniqueMeta(html, 'og:image:height'), String(bytes.readUInt32BE(20)));
      const { graph } = parseJsonLdTypes(html, rel);
      assert.deepEqual(graph.find(x => x['@type'] === 'TechArticle').image, [url]);
    });
  }

  it('keeps the original 1200 × 630 JPEG for home and articles', async () => {
    const { default: sharp } = await import('sharp');
    const file = '/images/og-cover-v2.jpg';
    const { width, height, format } = await sharp('public' + file).metadata();
    assert.deepEqual([width, height, format], [1200, 630, 'jpeg']);
    for (const rel of ['index.html', 'articles.html', ...getSlugs('articles').map(s => 'articles/' + s + '.html')]) {
      const html = readBuiltHtml(rel);
      assert.equal(uniqueMeta(html, 'og:image:type'), 'image/jpeg');
      assert.equal(uniqueMeta(html, 'og:image:width'), String(width));
      assert.equal(uniqueMeta(html, 'og:image:height'), String(height));
      for (const key of ['og:image', 'og:image:secure_url', 'twitter:image']) {
        assert.equal(uniqueMeta(html, key), SITE_URL + file);
      }
    }
  });

  it('shortens only four document titles and preserves original headlines and breadcrumbs', () => {
    const overrides = {
      'projects/hybrid-graphrag-agent-platform': 'Hybrid GraphRAG & Agentic AI Platform',
      'articles/react-agent-and-mcp-tool-engine': 'ReAct Agents & MCP Runtime Guardrails',
      'articles/hybrid-graphrag-qdrant-neo4j': 'Hybrid GraphRAG with Qdrant & Neo4j',
      'articles/concurrency-and-idempotency-in-dotnet-ecommerce': 'Preventing Overselling in .NET',
    };
    const author = 'Nguyen Duong Thuan';
    const suffix = ' · ' + author;
    function assertTitle(html, expected) {
      const titles = [...html.matchAll(/<title>(.*?)<\/title>/g)].map(m => decoded(m[1]));
      assert.deepEqual(titles, [expected]);
      assert.equal(titles[0].split(author).length, 2);
    }
    assertTitle(readBuiltHtml('index.html'), author + ' — Software Engineer (.NET, Python & AI)');
    for (const key of ['projects', 'articles', 'uses']) {
      assertTitle(readBuiltHtml(key + '.html'), key[0].toUpperCase() + key.slice(1) + suffix);
    }
    for (const group of ['projects', 'articles']) {
      for (const slug of getSlugs(group)) {
        const key = group + '/' + slug;
        const { data } = matter(fs.readFileSync('content/' + key + '.mdx', 'utf8'));
        const html = readBuiltHtml(key + '.html');
        const original = data.title + (group === 'projects' ? ' — Case Study' : '');
        assertTitle(html, (overrides[key] ?? original) + suffix);
        assert.equal(uniqueMeta(html, 'og:title'), original + suffix);
        assert.equal(uniqueMeta(html, 'twitter:title'), original + suffix);
        const { graph } = parseJsonLdTypes(html, key);
        assert.equal(graph.find(x => x.headline)?.headline, original);
        assert.equal(graph.find(x => x['@type'] === 'BreadcrumbList').itemListElement.at(-1).name, data.title);
      }
    }
  });
});

describe('Theme before hydration', () => {
  const pages = [
    // Contact is dynamic. theme-system.spec.ts checks its actual response.
    'index.html', 'projects.html', 'articles.html', 'uses.html', '_not-found.html',
    ...['projects', 'articles'].flatMap(group => getSlugs(group).map(slug => group + '/' + slug + '.html')),
  ];

  it('ships one matching browser chrome color per system preference on every static page', () => {
    assert.equal(pages.length, 12);
    for (const path of pages) {
      const tags = readBuiltHtml(path).match(/<meta name="theme-color"[^>]+>/g) ?? [];
      assert.equal(tags.length, 2, path);
      for (const [mode, color] of [['light', '#faf9f5'], ['dark', '#0d0f0c']]) {
        const tag = tags.find(value => value.includes('media="(prefers-color-scheme: ' + mode + ')"'));
        assert.ok(tag?.includes('content="' + color + '"'), path + ' ' + mode);
      }
    }
  });

  it('ships collapsed theme disclosures with unique targets and no hard-coded html palette', () => {
    for (const path of pages) {
      const html = readBuiltHtml(path);
      assert.doesNotMatch(html, /<html[^>]*class="[^"]*\b(?:light|dark)\b/);
      const triggers = html.match(/<button[^>]*aria-label="Theme preferences"[^>]*>/g) ?? [];
      assert.equal(triggers.length, 2, path);
      const ids = triggers.map(tag => {
        assert.match(tag, /aria-expanded="false"/);
        const id = tag.match(/aria-controls="([^"]+)"/)?.[1];
        assert.ok(id && html.includes('id="' + id + '" hidden'), path);
        return id;
      });
      assert.equal(new Set(ids).size, 2, path);
    }
  });
});

it('ships an accessible GraphRAG link and responsive poster without preloading WebGL assets', () => {
  const html = readBuiltHtml('index.html');
  const card = html.match(/<article[^>]+data-project-slug="hybrid-graphrag-agent-platform"[\s\S]*?<\/article>/)?.[0];
  const link = card?.match(/<a [^>]+>[\s\S]*?<\/a>/)?.[0];
  assert.ok(link);
  assert.match(link, /href="\/projects\/hybrid-graphrag-agent-platform"/);
  assert.match(link, /data-preview-state="poster"/);
  assert.match(link, /Read .*case study/);
  assert.match(link, /<img [^>]*alt="Sanitized Knowledge Chat UI[^>]*srcSet="[^"]*graphrag-chat-preview\.png/i);
  assert.doesNotMatch(link, /<canvas/);
  assert.doesNotMatch(html, /<link [^>]*\.glb/i);
});

it('keeps all four original responsive images, links and labels in server HTML', () => {
  const html = readBuiltHtml('index.html');
  const cards = [...html.matchAll(/<article data-project-slug="([^"]+)"[\s\S]*?<\/article>/g)];
  const expected = [
    ['hybrid-graphrag-agent-platform', 'laptop', 'graphrag-chat-preview.png', 'Sanitized UI Preview'],
    ['glasses-ecommerce', 'phones', 'glasses-ecommerce-preview.png', 'Storefront UI Preview'],
    ['reactivities', 'laptop', 'reactivities-preview.png', 'Event Feed Preview'],
    ['study-hub', 'scorecard', 'studyhub-grading.png', 'Exam Grading Example'],
  ];
  assert.deepEqual(cards.map(card => card[1]), expected.map(row => row[0]));
  for (const [i, [slug, kind, filename, label]] of expected.entries()) {
    const link = cards[i][0].match(/<a [^>]+>[\s\S]*?<\/a>/)[0];
    assert.ok(link.includes('href="/projects/' + slug + '"'));
    assert.ok(link.includes('data-device="' + kind + '"'));
    assert.ok(link.includes(label));
    assert.match(link, /Read .*case study/);
    assert.match(link, /<img [^>]*alt="[^"]+"[^>]*srcSet="[^"]+"/i);
    assert.ok(link.includes(filename));
    assert.doesNotMatch(link, /<canvas|<button|tabindex=/i);
  }
  assert.doesNotMatch(html, /<link [^>]*(?:\.glb|glasses-(?:product|lenses)\.webp)/i);
});


describe('Project preview build mode configuration', () => {
  it('verifies NEXT_PUBLIC_PROJECT_PREVIEW_MODE is valid and matches the built bundle mode', () => {
    const validModes = new Set(['', 'auto', 'economy']);
    const normalizeMode = (raw) => (raw === 'economy' ? 'economy' : 'auto');
    const { config } = JSON.parse(fs.readFileSync('.next/required-server-files.json', 'utf8'));
    const builtRaw = (config?.env?.PROJECT_PREVIEW_MODE_RAW ?? '').trim();
    assert.ok(
      validModes.has(builtRaw),
      `Invalid build-time NEXT_PUBLIC_PROJECT_PREVIEW_MODE="${builtRaw}". Expected unset, "auto", or "economy".`
    );
    const runtimeRaw = (process.env.NEXT_PUBLIC_PROJECT_PREVIEW_MODE ?? '').trim();
    assert.ok(
      validModes.has(runtimeRaw),
      `Invalid NEXT_PUBLIC_PROJECT_PREVIEW_MODE="${runtimeRaw}". Expected unset, "auto", or "economy".`
    );
    const builtMode = normalizeMode(builtRaw);
    const expectedMode = normalizeMode(runtimeRaw);
    assert.equal(
      builtMode,
      expectedMode,
      `Built preview mode "${builtMode}" (raw="${builtRaw}") does not match expected runtime mode "${expectedMode}" (raw="${runtimeRaw}").`
    );
  });
});
