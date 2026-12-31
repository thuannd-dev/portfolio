import { expect, test } from '@playwright/test';
import {
  measureGlassesScreens,
  measureGraphRagScreen,
  measureReactivitiesScreen,
} from '../e2e/helpers/device-screen-projection';
import {
  assertProjectCanvasRendered,
  emulateCapableDesktopHardware,
  installRetentionProbe,
  PROJECT_3D_SLUGS,
  waitForSettled3D,
} from './helpers/retention';

for (const cfg of [
  { width: 1366, height: 840, dpr: 1, scheme: 'light' as const },
  { width: 1366, height: 840, dpr: 1, scheme: 'dark' as const },
  { width: 1440, height: 900, dpr: 1, scheme: 'dark' as const },
  { width: 1366, height: 840, dpr: 2, scheme: 'light' as const },
]) {
  test(`desktop ${cfg.scheme} ${cfg.width}x${cfg.height} DPR ${cfg.dpr} preserves layout, textures, and offscreen resize/theme updates`, async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: cfg.width, height: cfg.height },
      deviceScaleFactor: cfg.dpr,
      reducedMotion: 'no-preference',
      colorScheme: cfg.scheme,
    });
    await emulateCapableDesktopHardware(context);
    try {
      const page = await context.newPage();
      const probe = await installRetentionProbe(page);
      await page.goto('/', { waitUntil: 'networkidle' });

      // Measure cold poster stage geometry before scrolling into #projects.
      const coldGeometry = await page.evaluate(() =>
        ['hybrid-graphrag-agent-platform', 'glasses-ecommerce', 'reactivities'].map((slug) => {
          const art = document.querySelector<HTMLElement>(`#projects article[data-project-slug="${slug}"]`)!;
          const stage = art.querySelector<HTMLElement>('[data-preview-state]')!;
          const h3 = art.querySelector('h3')!;
          const sr = stage.getBoundingClientRect();
          const hr = h3.getBoundingClientRect();
          return {
            slug,
            w: Math.round(sr.width),
            h: Math.round(sr.height),
            h3Left: Math.round(hr.left),
          };
        })
      );

      for (const slug of PROJECT_3D_SLUGS) {
        await waitForSettled3D(page, slug, 1500);
      }

      // Settled 3D must keep identical outer geometry and zero horizontal overflow.
      const settledGeometry = await page.evaluate(() =>
        ['hybrid-graphrag-agent-platform', 'glasses-ecommerce', 'reactivities'].map((slug) => {
          const art = document.querySelector<HTMLElement>(`#projects article[data-project-slug="${slug}"]`)!;
          const stage = art.querySelector<HTMLElement>('[data-preview-state]')!;
          const h3 = art.querySelector('h3')!;
          const sr = stage.getBoundingClientRect();
          const hr = h3.getBoundingClientRect();
          return {
            slug,
            w: Math.round(sr.width),
            h: Math.round(sr.height),
            h3Left: Math.round(hr.left),
          };
        })
      );
      expect(settledGeometry, `${cfg.width}x${cfg.height} ${cfg.scheme} dpr=${cfg.dpr}`).toEqual(
        coldGeometry
      );
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(
        0
      );

      // Verify DPR buffer sharpness & backdrop numerals across all 4 cards.
      for (const slug of PROJECT_3D_SLUGS) {
        const canvas = page.locator(`#projects article[data-project-slug="${slug}"] canvas`);
        const ratio = await canvas.evaluate((c: HTMLCanvasElement) => c.width / c.clientWidth);
        expect(ratio, `${slug} dpr=${cfg.dpr}`).toBeGreaterThan(cfg.dpr - 0.12);
        expect(ratio, `${slug} dpr=${cfg.dpr}`).toBeLessThanOrEqual(cfg.dpr + 0.12);
      }

      // Verify projected screen textures on all 3 devices (DPR 1 and DPR 2).
      await waitForSettled3D(page, 'hybrid-graphrag-agent-platform', 150);
      await expect
        .poll(() =>
          measureGraphRagScreen(
            page.locator('[data-project-slug="hybrid-graphrag-agent-platform"] canvas')
          )
        )
        .toEqual({ bright: true, menu: true, send: true });

      await waitForSettled3D(page, 'glasses-ecommerce', 150);
      await expect
        .poll(() =>
          measureGlassesScreens(page.locator('[data-project-slug="glasses-ecommerce"] canvas'))
        )
        .toEqual({ photo: true, tryOn: true, paper: true, choices: [true, true, true] });

      await waitForSettled3D(page, 'reactivities', 150);
      await expect
        .poll(() =>
          measureReactivitiesScreen(page.locator('[data-project-slug="reactivities"] canvas'))
        )
        .toEqual({ banner: true, feed: true, calendar: true });

      // Theme + viewport resize while all 3 cards are offscreen -> crisp & undistorted on return!
      if (cfg.width === 1366 && cfg.dpr === 1 && cfg.scheme === 'light') {
        await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
        await page.waitForTimeout(300);
        await page.emulateMedia({ colorScheme: 'dark' });
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.waitForTimeout(200);

        for (const slug of PROJECT_3D_SLUGS) {
          await waitForSettled3D(page, slug, 200);
          await assertProjectCanvasRendered(page, slug);
          const canvas = page.locator(`#projects article[data-project-slug="${slug}"] canvas`);
          const metrics = await canvas.evaluate((c: HTMLCanvasElement) => ({
            bufW: c.width,
            bufH: c.height,
            cssW: Math.round(c.clientWidth),
            cssH: Math.round(c.clientHeight),
          }));
          expect(Math.abs(metrics.bufW - metrics.cssW), `${slug} resized width`).toBeLessThanOrEqual(2);
          expect(Math.abs(metrics.bufH - metrics.cssH), `${slug} resized height`).toBeLessThanOrEqual(2);
        }
        await expect
          .poll(() =>
            measureReactivitiesScreen(page.locator('[data-project-slug="reactivities"] canvas'))
          )
          .toEqual({ banner: true, feed: true, calendar: true });
      }

      await probe.assertZeroErrors();
      await probe.cleanup();
    } finally {
      await context.close();
    }
  });
}

test('keyboard navigation, no-JS fallback, and 100/125/150/200% font scaling stay accessible with zero overflow', async ({
  browser,
  baseURL,
}) => {
  // 1. No-JS progressive enhancement: all 4 posters, links, and titles work cleanly.
  const noJsCtx = await browser.newContext({
    baseURL,
    viewport: { width: 1366, height: 840 },
    javaScriptEnabled: false,
  });
  try {
    const page = await noJsCtx.newPage();
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#projects article')).toHaveCount(4);
    await expect(page.locator('#projects canvas')).toHaveCount(0);
    await expect(page.locator('#projects article img')).toHaveCount(4);
    await page.locator('#projects article[data-project-slug="glasses-ecommerce"] a').first().click();
    await expect(page).toHaveURL(/\/projects\/glasses-ecommerce$/);
  } finally {
    await noJsCtx.close();
  }

  // 2. Desktop keyboard navigation + font scaling 100 -> 125 -> 150 -> 200 -> 100% with live retained 3D.
  const ctx = await browser.newContext({
    baseURL,
    viewport: { width: 1366, height: 840 },
    reducedMotion: 'no-preference',
    colorScheme: 'light',
  });
  await emulateCapableDesktopHardware(ctx);
  try {
    const page = await ctx.newPage();
    const probe = await installRetentionProbe(page);
    await page.goto('/', { waitUntil: 'networkidle' });
    for (const slug of PROJECT_3D_SLUGS) {
      await waitForSettled3D(page, slug, 300);
    }

    for (const scale of [100, 125, 150, 200, 100]) {
      await page.evaluate((s) => {
        document.documentElement.style.fontSize = `${s}%`;
      }, scale);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `1366px @ ${scale}% overflow`).toBeLessThanOrEqual(0);
    }

    // Keyboard activation on retained Glasses preview link navigates cleanly.
    const link = page.locator('#projects article[data-project-slug="glasses-ecommerce"] a').first();
    await link.focus();
    await expect(link).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/projects\/glasses-ecommerce$/);

    await probe.assertZeroErrors();
    await probe.cleanup();
  } finally {
    await ctx.close();
  }
});
