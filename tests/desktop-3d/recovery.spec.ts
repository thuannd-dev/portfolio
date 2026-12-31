import { expect, test } from '@playwright/test';
import {
  installRetentionProbe,
  PROJECT_3D_SLUGS,
  waitForSettled3D,
} from './helpers/retention';

test.use({
  viewport: { width: 1366, height: 840 },
  deviceScaleFactor: 1,
  reducedMotion: 'no-preference',
  colorScheme: 'light',
});

test('WebGL2 denial and forced context loss (active and retained offscreen) keep the other two cards safe and readable', async ({
  browser,
  baseURL,
}) => {
  // 1. Deny WebGL2 on Glasses only -> Glasses shows failed poster, GraphRAG & Reactivities still render 3D.
  const denyCtx = await browser.newContext({
    baseURL,
    viewport: { width: 1366, height: 840 },
    reducedMotion: 'no-preference',
    colorScheme: 'light',
  });
  try {
    const page = await denyCtx.newPage();
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (
        this: HTMLCanvasElement,
        type: string,
        ...rest: unknown[]
      ) {
        if (type === 'webgl2' && this.closest('[data-project-slug="glasses-ecommerce"]')) {
          return null;
        }
        return Reflect.apply(orig, this, [type, ...rest]);
      } as typeof HTMLCanvasElement.prototype.getContext;
    });
    const probe = await installRetentionProbe(page);
    await page.goto('/', { waitUntil: 'networkidle' });
    await waitForSettled3D(page, 'hybrid-graphrag-agent-platform', 300);

    const glassesStage = page.locator('[data-project-slug="glasses-ecommerce"] [data-preview-state]');
    await glassesStage.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(glassesStage).toHaveAttribute('data-preview-state', 'failed');
    await expect(glassesStage.locator('img')).toBeVisible();
    await expect(glassesStage.locator(':scope > div:has(img)')).toHaveCSS('opacity', '1');

    await waitForSettled3D(page, 'reactivities', 300);
    expect((await probe.snapshot()).liveProjectContexts).toBe(2);
    await probe.assertZeroErrors();
    await probe.cleanup();
  } finally {
    await denyCtx.close();
  }

  // 2. Forced context loss when ACTIVE (Reactivities) and when RETAINED OFFSCREEN (GraphRAG) with 3 scenes held.
  for (const target of ['reactivities', 'hybrid-graphrag-agent-platform'] as const) {
    const ctx = await browser.newContext({
      baseURL,
      viewport: { width: 1366, height: 840 },
      reducedMotion: 'no-preference',
      colorScheme: 'light',
    });
    try {
      const page = await ctx.newPage();
      const probe = await installRetentionProbe(page);
      await page.goto('/', { waitUntil: 'networkidle' });
      for (const slug of PROJECT_3D_SLUGS) {
        await waitForSettled3D(page, slug, 300);
      }
      // Reactivities is active in view; GraphRAG & Glasses are retained offscreen.
      expect((await probe.snapshot()).liveProjectContexts).toBe(3);

      expect(await probe.forceContextLoss(target)).toBe(true);
      const targetStage = page.locator(`[data-project-slug="${target}"] [data-preview-state]`);
      await expect(targetStage).toHaveAttribute('data-preview-state', 'failed', { timeout: 5000 });
      await expect(targetStage.locator('canvas')).toHaveCount(0);
      await expect(targetStage.locator(':scope > div:has(img)')).toHaveCSS('opacity', '1');

      // Session locks to economy (<=2 contexts) to avoid cascading context loss, while other 2 cards still work cleanly!
      await expect.poll(async () => (await probe.snapshot()).liveProjectContexts).toBeLessThanOrEqual(2);
      for (const survivor of PROJECT_3D_SLUGS.filter((s) => s !== target)) {
        await waitForSettled3D(page, survivor, 300);
        await expect(
          page.locator(`[data-project-slug="${survivor}"] [data-preview-state]`)
        ).toHaveAttribute('data-preview-state', 'ready');
      }
      expect((await probe.snapshot()).liveProjectContexts).toBeLessThanOrEqual(2);
      await probe.assertZeroErrors();
      await probe.cleanup();
    } finally {
      await ctx.close();
    }
  }
});

test('mid-flight abort after acquiring context, delayed import/GLB/decode, 12s deadline, and missing WEBGL_lose_context never leak contexts', async ({
  browser,
  baseURL,
}) => {
  // 1. Abort RIGHT AFTER canvas.getContext('webgl2') (while await loadLaptop is pending!) -> immediate dispose & 0 live contexts.
  {
    const ctx = await browser.newContext({
      baseURL,
      viewport: { width: 1366, height: 840 },
      reducedMotion: 'no-preference',
      colorScheme: 'light',
    });
    try {
      const page = await ctx.newPage();
      const probe = await installRetentionProbe(page);
      await page.addInitScript(() => {
        let triggered = false;
        const orig = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (
          this: HTMLCanvasElement,
          type: string,
          ...rest: unknown[]
        ) {
          const res = Reflect.apply(orig, this, [type, ...rest]);
          if (
            !triggered &&
            type === 'webgl2' &&
            res &&
            this.closest('[data-project-slug="hybrid-graphrag-agent-platform"] [data-preview-state]')
          ) {
            triggered = true;
            // Trigger revocation on the next microtask while loadLaptop() is suspended!
            queueMicrotask(() => {
              window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
            });
          }
          return res;
        } as typeof HTMLCanvasElement.prototype.getContext;
      });
      await page.goto('/', { waitUntil: 'networkidle' });
      const stage = page.locator('[data-project-slug="hybrid-graphrag-agent-platform"] [data-preview-state]');
      await stage.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.waitForTimeout(700);
      const snap = await probe.snapshot();
      expect(snap.totalProjectContextsCreated).toBe(1);
      expect(snap.liveProjectContexts, 'context aborted mid-parse must be immediately lost').toBe(0);
      expect(snap.projectCanvasesInDom).toBe(0);
      await expect(stage).toHaveAttribute('data-preview-state', 'poster');

      // Recovering via pageshow mounts cleanly without stale state.
      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
      await waitForSettled3D(page, 'hybrid-graphrag-agent-platform', 300);
      expect((await probe.snapshot()).liveProjectContexts).toBe(1);
      await probe.assertZeroErrors();
      await probe.cleanup();
    } finally {
      await ctx.close();
    }
  }

  // 2. Delayed import & GLB: scroll away mid-load -> unblock late -> 0 leaked contexts & loader stays hidden.
  {
    const ctx = await browser.newContext({
      baseURL,
      viewport: { width: 1366, height: 840 },
      reducedMotion: 'no-preference',
      colorScheme: 'light',
    });
    try {
      const page = await ctx.newPage();
      const probe = await installRetentionProbe(page);
      let releaseGlb!: () => void;
      const gate = new Promise<void>((r) => {
        releaseGlb = r;
      });
      await page.route('**/models/portfolio/iphone-11.glb', async (route) => {
        await gate;
        await route.continue().catch(() => {});
      });
      const stage = page.locator('[data-project-slug="glasses-ecommerce"] [data-preview-state]');
      try {
        await page.goto('/', { waitUntil: 'networkidle' });
        await stage.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await expect(stage).toHaveAttribute('data-preview-state', 'loading');
        // Abort before first frame by scrolling back to top!
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        await expect(stage).toHaveAttribute('data-preview-state', 'poster');
      } finally {
        releaseGlb();
      }
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(300);
      expect((await probe.snapshot()).liveProjectContexts).toBe(0);
      await expect(stage).toHaveAttribute('data-preview-state', 'poster');
      await expect(stage.locator(':scope > [class*="loader"]')).toHaveCSS('opacity', '0');
      await probe.assertZeroErrors();
      await probe.cleanup();
    } finally {
      await ctx.close();
    }
  }

  // 3. 12s deadline on desktop while granted -> fails cleanly, late unblock cannot resurrect canvas or loader.
});

test('12s desktop deadline and missing WEBGL_lose_context extension dispose cleanly without leaking contexts', async ({
  browser,
  baseURL,
}) => {
  // 1. 12s deadline on desktop while granted -> fails cleanly, late unblock cannot resurrect canvas or loader.
  {
    const ctx = await browser.newContext({
      baseURL,
      viewport: { width: 1366, height: 840 },
      reducedMotion: 'no-preference',
      colorScheme: 'light',
    });
    try {
      const page = await ctx.newPage();
      const probe = await installRetentionProbe(page);
      let release!: () => void;
      const gate = new Promise<void>((r) => {
        release = r;
      });
      await page.route('**/models/portfolio/iphone-11.glb', async (route) => {
        await gate;
        await route.continue().catch(() => {});
      });
      const stage = page.locator('[data-project-slug="glasses-ecommerce"] [data-preview-state]');
      try {
        await page.goto('/', { waitUntil: 'networkidle' });
        await stage.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await expect(stage).toHaveAttribute('data-preview-state', 'loading');
        await expect(stage).toHaveAttribute('data-preview-state', 'failed', { timeout: 14500 });
        await expect(stage.locator(':scope > [class*="loader"]')).toHaveCSS('opacity', '0');
        await expect(stage.locator(':scope > div:has(img)')).toHaveCSS('opacity', '1');
      } finally {
        release();
      }
      await page.waitForTimeout(400);
      const afterDeadline = await probe.snapshot();
      expect(afterDeadline.contextsBySlug['glasses-ecommerce'] ?? []).toHaveLength(0);
      await expect(stage).toHaveAttribute('data-preview-state', 'failed');
      await expect(stage.locator('canvas')).toHaveCount(0);
      await probe.assertZeroErrors();
      await probe.cleanup();
    } finally {
      await ctx.close();
    }
  }

  // 4. Missing WEBGL_lose_context extension: verify explicit GPU FBO/texture disposal & DOM canvas removal without assuming instant loss.
  {
    const ctx = await browser.newContext({
      baseURL,
      viewport: { width: 1366, height: 840 },
      reducedMotion: 'no-preference',
      colorScheme: 'light',
    });
    try {
      const page = await ctx.newPage();
      const probe = await installRetentionProbe(page);
      await page.addInitScript(() => {
        const origGetExt = WebGL2RenderingContext.prototype.getExtension;
        WebGL2RenderingContext.prototype.getExtension = function (name: string) {
          if (name === 'WEBGL_lose_context') return null;
          return Reflect.apply(origGetExt, this, [name]);
        };
      });
      await page.goto('/', { waitUntil: 'networkidle' });
      await waitForSettled3D(page, 'hybrid-graphrag-agent-platform', 300);
      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
      await expect(page.locator('#projects canvas')).toHaveCount(0);
      const snap = await probe.snapshot();
      const meta = snap.contextsBySlug['hybrid-graphrag-agent-platform'][0];
      expect(meta.fbosDeleted).toBeGreaterThanOrEqual(2);
      expect(meta.texturesDeleted).toBeGreaterThanOrEqual(3);
      await probe.assertZeroErrors();
      await probe.cleanup();
    } finally {
      await ctx.close();
    }
  }
});
