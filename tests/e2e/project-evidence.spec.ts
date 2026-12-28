import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'reduce' });

test('GraphRAG question and review steps fit narrow screens outside the scrolling graph', async ({
  page,
}) => {
  await page.goto('/projects/hybrid-graphrag-agent-platform', { waitUntil: 'networkidle' });
  const heading = page.locator('h3[id*="traceability-walkthrough"]');
  const question = page.locator('blockquote').filter({ hasText: 'HOLD' });
  const results = page.locator('ol').filter({ hasText: 'SCR-ORD-009' });
  await expect(question).toBeVisible();
  await expect(results).toContainText(/unverified/i);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const region of [heading, question, results]) {
      const fits = await region.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth && el.scrollWidth <= el.clientWidth + 1;
      });
      expect(fits, region + ' at ' + width).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width
    );
  }
});

test('Study-Hub cards and hero load the shared illustration in the existing 16:9 frame', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/projects/study-hub', { waitUntil: 'networkidle' });
  const path = new URL((await page.locator('meta[property="og:image"]').getAttribute('content'))!)
    .pathname;
  const alt = await page.locator('meta[property="og:image:alt"]').getAttribute('content');
  for (const route of ['/projects/study-hub', '/projects', '/']) {
    if (route !== '/projects/study-hub') await page.goto(route, { waitUntil: 'networkidle' });
    const img = page.getByRole('img', { name: /Study-Hub.*grading/i });
    await img.scrollIntoViewIfNeeded();
    await expect(img).toHaveAttribute('alt', alt!);
    const image = await img.evaluate(async (el: HTMLImageElement) => {
      await el.decode();
      const url = new URL(el.currentSrc);
      return {
        path: url.searchParams.get('url') ?? url.pathname,
        ratio: el.clientWidth / el.clientHeight,
      };
    });
    expect(image.path).toBe(path);
    expect(image.ratio).toBeCloseTo(16 / 9, 1);
  }
});

test('MobileToc works below 1280px across all case studies and articles (JS + No-JS) and yields to StickyToc at 1280px', async ({
  browser,
  page,
}) => {
  test.setTimeout(90_000);
  const routes = [
    '/projects/hybrid-graphrag-agent-platform',
    '/projects/glasses-ecommerce',
    '/projects/reactivities',
    '/projects/study-hub',
    '/articles/react-agent-and-mcp-tool-engine',
    '/articles/hybrid-graphrag-qdrant-neo4j',
    '/articles/concurrency-and-idempotency-in-dotnet-ecommerce',
  ];

  // 1. Visibility boundary (< 1280px shows MobileToc only; >= 1280px shows StickyToc only)
  for (const route of routes) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(route, { waitUntil: 'networkidle' });
    const mobileToc = page.locator('details[data-mobile-toc]');
    const stickyToc = page.locator('aside[aria-label="Table of contents"]');
    await expect(mobileToc, `${route}@390px`).toBeVisible();
    await expect(stickyToc, `${route}@390px`).toBeHidden();

    // Open MobileToc, activate a heading link -> closes details, scrolls heading below mobile header, focuses heading
    await mobileToc.locator('summary').click();
    await expect(mobileToc).toHaveAttribute('open', '');
    const secondLink = mobileToc.locator('a[href^="#"]').nth(1);
    const targetHref = await secondLink.getAttribute('href');
    expect(targetHref).toBeTruthy();
    await secondLink.click();
    await expect(mobileToc).not.toHaveAttribute('open', '');

    const targetId = targetHref!.slice(1);
    await expect.poll(() => new URL(page.url()).hash).toBe(targetHref);
    const headingCheck = await page.evaluate((id) => {
      const heading = document.getElementById(id);
      const header = document.getElementById('mobile-site-header');
      if (!heading) return null;
      const hRect = heading.getBoundingClientRect();
      const headerBottom = header ? header.getBoundingClientRect().bottom : 0;
      return {
        focused: document.activeElement === heading,
        belowHeader: hRect.top >= headerBottom - 2,
        inViewport: hRect.top < window.innerHeight,
      };
    }, targetId);
    expect(headingCheck, `${route} heading target`).toEqual({
      focused: true,
      belowHeader: true,
      inViewport: true,
    });

    // Check 1279px vs 1280px exact boundary on first project & first article
    if (
      route === '/projects/hybrid-graphrag-agent-platform' ||
      route === '/articles/react-agent-and-mcp-tool-engine'
    ) {
      for (const w of [320, 768, 1024, 1279]) {
        await page.setViewportSize({ width: w, height: 844 });
        await expect(mobileToc, `${route}@${w}px`).toBeVisible();
        await expect(stickyToc, `${route}@${w}px`).toBeHidden();
      }
      await page.setViewportSize({ width: 1280, height: 844 });
      await expect(mobileToc, `${route}@1280px`).toBeHidden();
      await expect(stickyToc, `${route}@1280px`).toBeVisible();
    }
  }

  // 2. No-JS native <details> toggle + anchor navigation
  const noJsCtx = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  });
  try {
    const noJsPage = await noJsCtx.newPage();
    await noJsPage.goto('/projects/glasses-ecommerce');
    const details = noJsPage.locator('details[data-mobile-toc]');
    await expect(details).toBeVisible();
    await details.locator('summary').click();
    await expect(details).toHaveAttribute('open', '');
    const firstLink = details.locator('a[href^="#"]').first();
    const href = await firstLink.getAttribute('href');
    await firstLink.click();
    expect(new URL(noJsPage.url()).hash).toBe(href);
  } finally {
    await noJsCtx.close();
  }
});

test('Diagram toolbar fits cleanly at 390px with >=40px touch targets, updated hint, and Glasses CTA aligns on 1280–1440px', async ({
  page,
}) => {
  // 1. Diagram toolbar at 390px/100% across all 4 projects
  await page.setViewportSize({ width: 390, height: 844 });
  for (const slug of [
    'hybrid-graphrag-agent-platform',
    'glasses-ecommerce',
    'reactivities',
    'study-hub',
  ]) {
    await page.goto(`/projects/${slug}`, { waitUntil: 'networkidle' });
    const fig = page.locator('figure').first();
    await fig.scrollIntoViewIfNeeded();

    const toolbarInfo = await fig.evaluate((f) => {
      const toolbar = f.querySelector('div > div:first-child');
      if (!toolbar) return null;
      const rightGroup = toolbar.children[1];
      const rightButtons = rightGroup ? [...rightGroup.querySelectorAll('button')] : [];
      const rowCenters = rightButtons.map((b) => {
        const r = b.getBoundingClientRect();
        return r.top + r.height / 2;
      });
      const minHeight = Math.min(...rightButtons.map((b) => b.getBoundingClientRect().height));
      const expandBtn = toolbar.querySelector('button[aria-label="Expand diagram fullscreen"]');
      const expandRect = expandBtn?.getBoundingClientRect();
      return {
        rightSpreadPx: Math.max(...rowCenters) - Math.min(...rowCenters),
        minHeight: Math.round(minHeight),
        expandW: expandRect ? Math.round(expandRect.width) : 0,
        expandH: expandRect ? Math.round(expandRect.height) : 0,
        overflowX: toolbar.scrollWidth > toolbar.clientWidth + 1,
      };
    });

    expect(toolbarInfo, slug).not.toBeNull();
    expect(toolbarInfo!.rightSpreadPx, `${slug} right controls single row`).toBeLessThan(2);
    expect(toolbarInfo!.minHeight, `${slug} >=40px touch height`).toBeGreaterThanOrEqual(40);
    expect(toolbarInfo!.expandW, `${slug} expand width`).toBeGreaterThanOrEqual(40);
    expect(toolbarInfo!.expandH, `${slug} expand height`).toBeGreaterThanOrEqual(40);
    expect(toolbarInfo!.overflowX, `${slug} toolbar overflow`).toBe(false);

    // Updated inspector hint text
    await expect(fig).toContainText('Select a node, drag to explore, or use Steps.');
  }

  // Synced RotateCcw title (inline vs fullscreen)
  await page.goto('/projects/glasses-ecommerce', { waitUntil: 'networkidle' });
  const fig = page.locator('figure').first();
  await fig.getByRole('button', { name: 'Zoom in diagram' }).click();
  await expect(fig.getByRole('button', { name: 'Reset zoom and pan' })).toHaveAttribute(
    'title',
    'Reset diagram to 100%'
  );
  await fig.getByRole('button', { name: 'Expand diagram fullscreen' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Zoom in diagram' }).click();
  await expect(dialog.getByRole('button', { name: 'Reset zoom and pan' })).toHaveAttribute(
    'title',
    'Fit to screen'
  );
  await page.keyboard.press('Escape');

  // 2. GraphRAG GID-402 ASCII vertical alignment regression guard (A11)
  await page.goto('/projects/hybrid-graphrag-agent-platform', { waitUntil: 'networkidle' });
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const spread = await page.evaluate(() => {
      const pre = [...document.querySelectorAll('.prose-mdx pre')].find((el) =>
        el.textContent?.includes('GID-402')
      );
      if (!pre) return -1;
      const walker = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT);
      const lefts: number[] = [];
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const text = node.textContent ?? '';
        let idx = text.indexOf('GID-402');
        while (idx !== -1) {
          const range = document.createRange();
          range.setStart(node, idx);
          range.setEnd(node, idx + 'GID-402'.length);
          lefts.push(range.getBoundingClientRect().left);
          idx = text.indexOf('GID-402', idx + 7);
        }
      }
      return lefts.length >= 4 ? Math.max(...lefts) - Math.min(...lefts) : -1;
    });
    expect(spread, `GID-402 alignment at ${width}px`).toBeGreaterThanOrEqual(0);
    expect(spread, `GID-402 alignment at ${width}px`).toBeLessThan(1);
  }

  // 3. Glasses Card 02 CTA aligns on a single row at 1280–1440px (using centerY)
  await page.goto('/', { waitUntil: 'networkidle' });
  for (const width of [1280, 1366, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const glasses = page.locator('#projects article').filter({ hasText: 'Glasses E-commerce Platform' });
    const centers = await glasses.evaluate((article) => {
      const actions = [...article.querySelectorAll('a')].filter((a) =>
        /Read Case Study|GitHub|Live Demo/.test(a.textContent ?? '')
      );
      return actions.map((a) => {
        const r = a.getBoundingClientRect();
        return r.top + r.height / 2;
      });
    });
    expect(centers, `Glasses CTA count at ${width}px`).toHaveLength(3);
    expect(
      Math.max(...centers) - Math.min(...centers),
      `Glasses CTA single row centerY spread at ${width}px`
    ).toBeLessThan(1);
  }
});
