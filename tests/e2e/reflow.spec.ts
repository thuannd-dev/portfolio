import { expect, test, type Page } from '@playwright/test';
import { profile } from '../../src/data/profile';

const routes = [
  '/',
  '/contact',
  '/projects',
  '/articles',
  '/uses',
  '/projects/hybrid-graphrag-agent-platform',
  '/projects/study-hub',
  '/articles/react-agent-and-mcp-tool-engine',
];
const viewports = [
  [320, 568],
  [375, 812],
  [390, 844],
  [768, 1024],
  [1024, 600],
  [1366, 768],
  [1920, 1080],
];
const pill = '#intro h1 span[class*="accent-highlight-bg"]';
const targets = [
  'header a',
  'aside a',
  '#experience li > span:last-child',
  '#skills .group > div:first-of-type > span:first-child',
  'header button',
  'main a',
  'main button',
  'footer a',
  'form input:not([name="website"])',
  'form textarea',
  '#contact-result span',
  '#experience .uppercase',
  '#highlights .tabular-nums',
  'main :is(h1,h2,h3,h4)',
  'article header span.rounded-full',
  'article figure figcaption',
  pill,
].join(',');

// Text-only scaling. Keep the layout viewport fixed (different from browser zoom).
async function scale(page: Page, percent: number, noJS = false) {
  await page.evaluate(
    async ({ value, noJS }) => {
      const style =
        document.querySelector('#test-font') ??
        document.head.appendChild(document.createElement('style'));
      style.id = 'test-font';
      style.textContent = 'html { font-size: ' + value + '% !important }';
      await document.fonts.ready;
      if (!noJS)
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        );
    },
    { value: percent, noJS }
  );
}

async function checkWidth(page: Page, percent: number, selector = targets) {
  const metrics = await page.evaluate((selector) => {
    const root = document.documentElement;
    const describe = (el: Element) => ({
      tag: el.tagName,
      classes: el.getAttribute('class'),
      rect: el.getBoundingClientRect().toJSON(),
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    });
    const issues = [];
    for (const el of document.querySelectorAll(selector)) {
      if (
        !el.getBoundingClientRect().width ||
        el.closest('pre,[data-diagram-stage],.sr-only') ||
        getComputedStyle(el).visibility === 'hidden'
      )
        continue;
      const rect = el.getBoundingClientRect();
      let parent = el.parentElement;
      let overflowing: Element | null = null;
      let clipped = false;
      while (parent && parent !== root) {
        const box = parent.getBoundingClientRect();
        if (parent.scrollWidth > parent.clientWidth + 1) overflowing ??= parent;
        if (
          getComputedStyle(parent).overflowX !== 'visible' &&
          (rect.left < box.left - 1 || rect.right > box.right + 1)
        ) {
          clipped = true;
          break;
        }
        parent = parent.parentElement;
      }
      if (
        rect.left < -1 ||
        rect.right > root.clientWidth + 1 ||
        clipped ||
        (el.clientWidth &&
          el.scrollWidth > el.clientWidth + 1 &&
          el.matches(
            'button,.btn-tactile,[href^="mailto:"],footer a,span,figcaption,h1,h2,h3,h4,.tabular-nums'
          ))
      ) {
        issues.push({
          element: describe(el),
          parent: describe((clipped ? parent : overflowing) ?? el.parentElement ?? root),
        });
      }
    }
    return {
      route: location.pathname,
      theme: root.classList.contains('light') ? 'light' : 'dark',
      width: root.clientWidth,
      documentWidth: root.scrollWidth,
      issues,
    };
  }, selector);
  if (metrics.documentWidth <= metrics.width + 1 && !metrics.issues.length) return;
  const id = metrics.width + '-' + percent + '-' + test.info().errors.length;
  await test.info().attach(id + '.json', {
    body: JSON.stringify({ ...metrics, percent }, null, 2),
    contentType: 'application/json',
  });
  const top = metrics.issues[0]?.element.rect.top ?? 0;
  await page.evaluate(
    (top) => window.scrollBy({ top: top - innerHeight / 3, behavior: 'instant' }),
    top
  );
  await test
    .info()
    .attach(id + '.png', { body: await page.screenshot(), contentType: 'image/png' });
  expect
    .soft(
      metrics.issues.length + Math.max(0, metrics.documentWidth - metrics.width - 1),
      JSON.stringify({ ...metrics, percent, issues: metrics.issues.slice(0, 1) })
    )
    .toBe(0);
}

test.use({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' });
for (const theme of ['dark', 'light'] as const) {
  test('Text reflow and viewport controls in ' + theme, async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
    for (const route of routes) {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto(route, { waitUntil: 'networkidle' });
      await expect(page.locator('html')).toHaveClass(new RegExp('\\b' + theme + '\\b'));
      if (route === '/') await expect(page.locator(pill)).toHaveText(profile.disciplines[0]);
      for (const [width, height] of viewports) {
        await page.setViewportSize({ width, height });
        for (const percent of [100, 125, 150, 200]) {
          await scale(page, percent);
          await checkWidth(page, percent);
        }
        await page.locator('#test-font').evaluate((el) => el.remove());
      }
    }
  });
}

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`Study-Hub fits every frame when text returns from 200% to 100% (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('/projects/study-hub', { waitUntil: 'networkidle' });
    const caption = page.locator('article figure figcaption').filter({ hasText: 'CacheRepository' });
    await expect(caption).toBeVisible();

    for (const width of [320, 375, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const samples = await caption.evaluate(async (el) => {
        const root = document.documentElement;
        const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        const measure = () => ({
          page: root.scrollWidth,
          viewport: root.clientWidth,
          text: el.scrollWidth,
          box: el.clientWidth,
          font: getComputedStyle(el).fontSize,
        });
        root.style.setProperty('font-size', '200%', 'important');
        await document.fonts.ready;
        for (let i = 0; i < 6; i++) await frame();
        const large = measure();

        // Waiting for a settled layout here would miss the one-frame overflow.
        root.style.setProperty('font-size', '100%', 'important');
        const frames = [];
        for (let i = 0; i < 12; i++) {
          await frame();
          frames.push(measure());
        }
        root.style.removeProperty('font-size');
        return { large, frames };
      });
      expect(samples.large.font).toBe('24px');
      expect(samples.frames.at(-1)?.font).toBe('12px');
      const overflow = samples.frames.flatMap((sample, index) =>
        sample.page > sample.viewport || sample.text > sample.box
          ? [{ frame: index + 1, ...sample }]
          : []
      );
      expect.soft(overflow, `Transient overflow at ${width}px`).toEqual([]);
    }
  });
}

test('200% menu, stable About copy and contact error actions', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          document.body.dataset.copied = text;
        },
      },
    })
  );
  await page.goto('/', { waitUntil: 'networkidle' });
  await scale(page, 200);
  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await expect(page.getByRole('button', { name: 'Close navigation menu' })).toBeFocused();
  await checkWidth(page, 200, '#mobile-nav-drawer :is(button,a,span)');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const copy = page.locator('#about button').filter({ hasText: profile.email });
  const size = await copy.boundingBox();
  await copy.click();
  const copied = page.getByRole('button', { name: 'Copied Email!' });
  await expect(copied).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-copied', profile.email);
  await expect
    .poll(() => copied.boundingBox())
    .toMatchObject({ width: size!.width, height: size!.height });
  await checkWidth(page, 200);
  await page.goto('/contact', { waitUntil: 'networkidle' });
  await scale(page, 200);
  await page.locator('form button[type=submit]').click();
  await expect(page.locator('#contact-result a')).toHaveAttribute(
    'href',
    'mailto:' + profile.email
  );
  await checkWidth(page, 200);
  await page.locator('#contact-result button').click();
  await expect(page.locator('body')).toHaveAttribute('data-copied', profile.email);
  await page.locator('#contact-message').fill('ậ'.repeat(4000));
  await page.locator('#contact-name').fill('Nguyễn An');
  await page.locator('#contact-email').fill('qa@example.com');
  await checkWidth(page, 200);
  const message = 'Không thể gửi thư. Vui lòng liên hệ qua ' + 'ậ'.repeat(80) + '@example.com';
  await page.route('**/api/contact', (route) =>
    route.fulfill({
      status: 503,
      json: { ok: false, code: 'MAIL_NOT_CONFIGURED', error: message },
    })
  );
  await page.locator('form button[type=submit]').click();
  await expect(page.locator('#contact-result')).toContainText(message);
  await checkWidth(page, 200);
});

test('200% mailto fallback without JavaScript', async ({ browser }) => {
  const page = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 568 },
  });
  try {
    for (const route of ['/', '/contact']) {
      await page.goto(route);
      await scale(page, 200, true);
      const scope = page.locator(route === '/' ? '#about' : 'main');
      await expect(
        scope.locator('a[href^="mailto:"]').filter({ hasText: profile.email })
      ).toHaveAttribute('href', 'mailto:' + profile.email);
      await expect(scope.locator('button').filter({ hasText: /copy|@/i })).toHaveCount(0);
      await checkWidth(page, 200);
    }
  } finally {
    await page.close();
  }
});

test('All four animated disciplines fit at 200% at their normal cadence', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await scale(page, 200);
  expect(profile.disciplines).toHaveLength(4);
  for (const text of profile.disciplines) {
    const active = page.locator(pill).filter({ hasText: text });
    await expect(active).toHaveCSS('opacity', '1', { timeout: 16000 });
    await checkWidth(page, 200, pill + ', #intro h1 span.inline-grid');
  }
});

test('Project metadata grid keeps zero text overlap, bounds, and 640px breakpoint across all 192 cases', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const projectSlugs = [
    'hybrid-graphrag-agent-platform',
    'glasses-ecommerce',
    'reactivities',
    'study-hub',
  ];
  const widths = [320, 360, 375, 390, 414, 639, 640, 768, 1023, 1024, 1280, 1366];
  const fontScales = [100, 125, 150, 200];
  const breakpointWidths = [623, 624, 625, 639, 640, 641];

  async function inspectDl() {
    return page.evaluate(() => {
      const dl = document.querySelector('article header dl');
      if (!dl) return { missing: true as const };
      const dlRect = dl.getBoundingClientRect();

      const collectTextRects = (root: Element): DOMRect[] => {
        const rects: DOMRect[] = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let node: Node | null;
        while ((node = walker.nextNode())) {
          if (!node.textContent || !node.textContent.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const r of range.getClientRects()) {
            if (r.width > 0 && r.height > 0) rects.push(r);
          }
        }
        return rects;
      };

      const isClipped = (el: Element): boolean => {
        const s = getComputedStyle(el);
        const clipX = s.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1;
        const clipY = s.overflowY !== 'visible' && el.scrollHeight > el.clientHeight + 1;
        return clipX || clipY;
      };

      const inspectPart = (el: Element | null) => {
        if (!el) {
          return {
            text: '',
            visible: false,
            rect: null as DOMRect | null,
            textRects: [] as DOMRect[],
            clipped: false,
          };
        }
        const visible = el.checkVisibility({
          opacityProperty: true,
          visibilityProperty: true,
        });
        const rect = el.getBoundingClientRect();
        const text = el.textContent?.trim() ?? '';
        const textRects = visible ? collectTextRects(el) : [];
        const clipped = isClipped(el);
        return { text, visible, rect, textRects, clipped };
      };

      const dlClipped = isClipped(dl);
      const cells = [...dl.children].filter((el) => el.tagName === 'DIV');
      const cellData = cells.map((cell) => {
        const dt = inspectPart(cell.querySelector('dt'));
        const dd = inspectPart(cell.querySelector('dd'));
        return {
          dtText: dt.text,
          ddText: dd.text,
          box: cell.getBoundingClientRect(),
          overflowClipped: dlClipped || isClipped(cell) || dt.clipped || dd.clipped,
          dtHiddenOrEmpty:
            !dt.visible ||
            !dt.text ||
            !dt.rect ||
            dt.rect.width <= 0 ||
            dt.rect.height <= 0 ||
            dt.textRects.length === 0,
          ddHiddenOrEmpty:
            !dd.visible ||
            !dd.text ||
            !dd.rect ||
            dd.rect.width <= 0 ||
            dd.rect.height <= 0 ||
            dd.textRects.length === 0,
          textRects: [...dt.textRects, ...dd.textRects],
        };
      });

      const overlaps: string[] = [];
      for (let i = 0; i < cellData.length; i += 1) {
        for (let j = i + 1; j < cellData.length; j += 1) {
          outer: for (const a of cellData[i].textRects) {
            for (const b of cellData[j].textRects) {
              const ow = Math.min(a.right, b.right) - Math.max(a.left, b.left);
              const oh = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
              if (ow > 1 && oh > 1) {
                overlaps.push(`${cellData[i].dtText}<->${cellData[j].dtText}`);
                break outer;
              }
            }
          }
        }
      }

      const outOfBounds = cellData.filter((c) =>
        c.textRects.some(
          (r) =>
            r.left < dlRect.left - 1 ||
            r.right > dlRect.right + 1 ||
            r.top < dlRect.top - 1 ||
            r.bottom > dlRect.bottom + 1
        )
      ).length;
      const clipped = cellData.filter((c) => c.overflowClipped).length;
      const empty = cellData.filter(
        (c) =>
          c.box.width <= 0 ||
          c.box.height <= 0 ||
          c.dtHiddenOrEmpty ||
          c.ddHiddenOrEmpty
      ).length;

      const firstTop = cellData[0]?.box.top ?? 0;
      const firstRowCols = cellData.filter((c) => Math.abs(c.box.top - firstTop) < 4).length;

      return {
        missing: false as const,
        cellCount: cells.length,
        labels: cellData.map((c) => c.dtText),
        timeline: cellData[1]?.ddText ?? '',
        overlaps,
        outOfBounds,
        clipped,
        empty,
        firstRowCols,
        docOverflow: Math.max(
          0,
          Math.round(document.documentElement.scrollWidth - document.documentElement.clientWidth)
        ),
      };
    });
  }

  for (const slug of projectSlugs) {
    await page.setViewportSize({ width: 1366, height: 844 });
    await page.goto(`/projects/${slug}`, { waitUntil: 'networkidle' });

    const defaultCheck = await inspectDl();
    expect(defaultCheck.missing).toBe(false);
    if (!defaultCheck.missing) {
      expect(defaultCheck.labels).toEqual(['Role', 'Timeline', 'Engineering Focus', 'Read Time']);
      expect(defaultCheck.timeline).not.toMatch(/^\d{4}\s*·\s*\d{2}\/\d{4}/);
    }

    for (const width of widths) {
      await page.setViewportSize({ width, height: 844 });
      for (const percent of fontScales) {
        await scale(page, percent);
        const result = await inspectDl();
        expect(result.missing, `${slug}@${width}/${percent}%`).toBe(false);
        if (!result.missing) {
          expect.soft(result.cellCount, `${slug}@${width}/${percent}% cellCount`).toBe(4);
          expect.soft(result.overlaps, `${slug}@${width}/${percent}% overlaps`).toEqual([]);
          expect.soft(result.outOfBounds, `${slug}@${width}/${percent}% outOfBounds`).toBe(0);
          expect.soft(result.clipped, `${slug}@${width}/${percent}% clipped`).toBe(0);
          expect.soft(result.empty, `${slug}@${width}/${percent}% empty`).toBe(0);
          expect.soft(result.docOverflow, `${slug}@${width}/${percent}% docOverflow`).toBe(0);
        }
      }
    }

    // Preserve exact 640px 2->4 column transition at 100% text scale
    await scale(page, 100);
    for (const width of breakpointWidths) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(
        () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
      );
      const bp = await inspectDl();
      expect(bp.missing).toBe(false);
      if (!bp.missing) {
        expect
          .soft(bp.firstRowCols, `${slug} 100% columns at ${width}px`)
          .toBe(width >= 640 ? 4 : 2);
      }
    }
  }
});

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`Phase 5B interactive states fit every frame on 200% -> 100% without overflow (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await page.setViewportSize({ width: 390, height: 844 });

    // 1. MobileToc open + Diagram toolbar on GraphRAG
    await page.goto('/projects/hybrid-graphrag-agent-platform', { waitUntil: 'networkidle' });
    await page.locator('details[data-mobile-toc] summary').click();
    await expect(page.locator('details[data-mobile-toc]')).toHaveAttribute('open', '');

    const checkTransition = async (selector: string, label: string) => {
      const res = await page.evaluate(async (sel) => {
        const root = document.documentElement;
        const el = document.querySelector(sel);
        if (!el) return { missing: true as const };
        const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
        const measure = () => {
          const rect = el.getBoundingClientRect();
          let childClipped = false;
          for (const child of el.querySelectorAll('a, button, summary, span, p')) {
            const cr = child.getBoundingClientRect();
            if (!cr.width || child.closest('.sr-only,[data-diagram-stage]')) continue;
            if (cr.left < -1 || cr.right > root.clientWidth + 1) {
              childClipped = true;
              break;
            }
          }
          return {
            docOverflow: root.scrollWidth > root.clientWidth + 1,
            elRightOverflow: rect.right > root.clientWidth + 1,
            childClipped,
          };
        };
        root.style.setProperty('font-size', '200%', 'important');
        await document.fonts.ready;
        for (let i = 0; i < 4; i++) await frame();
        const at200 = measure();
        root.style.setProperty('font-size', '100%', 'important');
        const badFrames: number[] = [];
        for (let i = 0; i < 8; i++) {
          await frame();
          const m = measure();
          if (m.docOverflow || m.elRightOverflow || m.childClipped) badFrames.push(i + 1);
        }
        root.style.removeProperty('font-size');
        return { missing: false as const, at200, badFrames };
      }, selector);
      expect(res.missing, label).toBe(false);
      if (!res.missing) {
        expect.soft(res.at200.docOverflow, `${label} 200% docOverflow`).toBe(false);
        expect.soft(res.at200.elRightOverflow, `${label} 200% rightOverflow`).toBe(false);
        expect.soft(res.at200.childClipped, `${label} 200% childClipped`).toBe(false);
        expect.soft(res.badFrames, `${label} 200%->100% frames`).toEqual([]);
      }
    };

    await checkTransition('details[data-mobile-toc]', 'MobileToc open');
    await checkTransition('figure > div > div:first-child', 'Diagram toolbar');

    // 2. Articles empty state with Clear filters
    await page.goto('/articles', { waitUntil: 'networkidle' });
    await page.locator('input[type="search"]').fill('nonexistent-reflow-check');
    await expect(page.getByRole('button', { name: /Clear filters/i })).toBeVisible();
    await checkTransition('main', 'Articles empty state');

    // 3. Mobile Drawer open
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await expect(page.locator('#mobile-nav-drawer')).toBeVisible();
    await checkTransition('#mobile-nav-drawer', 'Mobile drawer open');
    await page.keyboard.press('Escape');

    // 4. Glasses CTA row on home page
    await page.goto('/', { waitUntil: 'networkidle' });
    await checkTransition(
      '#projects article[data-project-slug="glasses-ecommerce"]',
      'Glasses CTA card'
    );

    // 5. Contact Validation Alert on /contact
    await page.goto('/contact', { waitUntil: 'networkidle' });
    await page.locator('form [type=submit]').click();
    await expect(page.locator('#contact-result [role=alert]')).toBeVisible();
    await checkTransition('#contact-result [role=alert]', 'Contact validation alert');
  });
}

test('Selected Work header fits 639-661px at 200% font without overflow-x clipping and Mobile Drawer avoids orphan wrap at 320px/200%', async ({
  page,
}) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await scale(page, 200);

  for (const width of [639, 640, 650, 660, 661]) {
    await page.setViewportSize({ width, height: 900 });
    await checkWidth(page, 200, '#projects h2, #projects a[href="/projects"]');
    const browseOverflow = await page.evaluate(() => {
      const root = document.documentElement;
      const link = document.querySelector('#projects a[href="/projects"]');
      if (!link) return { missing: true as const };
      const r = link.getBoundingClientRect();
      return {
        missing: false as const,
        docOverflow: root.scrollWidth - root.clientWidth,
        rightOverflow: r.right - root.clientWidth,
      };
    });
    expect(browseOverflow.missing, `width ${width}`).toBe(false);
    if (!browseOverflow.missing) {
      expect.soft(browseOverflow.docOverflow, `docOverflow at ${width}px/200%`).toBeLessThanOrEqual(1);
      expect.soft(browseOverflow.rightOverflow, `Browse link right clip at ${width}px/200%`).toBeLessThanOrEqual(1);
    }
  }

  // Mobile Drawer at 320px / 200% keeps Experience on a single clean line with zero overflow
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/projects', { waitUntil: 'networkidle' });
  await scale(page, 200);
  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await expect(page.locator('#mobile-nav-drawer')).toBeVisible();

  const drawerCheck = await page.evaluate(() => {
    const drawer = document.querySelector('#mobile-nav-drawer');
    const expLink = Array.from(document.querySelectorAll('#mobile-nav-drawer nav a')).find((a) =>
      a.textContent?.includes('Experience')
    );
    const labelSpan = expLink?.querySelector('span:first-child');
    if (!drawer || !labelSpan) return null;
    const range = document.createRange();
    range.selectNodeContents(labelSpan);
    const lines = new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.y / 4))).size;
    return {
      drawerOverflow: drawer.scrollWidth - drawer.clientWidth,
      experienceLines: lines,
    };
  });
  expect(drawerCheck).not.toBeNull();
  expect(drawerCheck!.drawerOverflow).toBeLessThanOrEqual(1);
  expect(drawerCheck!.experienceLines).toBe(1);
});
