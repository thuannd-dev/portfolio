import { expect, test, type Browser } from '@playwright/test';
import {
  emulateCapableDesktopHardware,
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

test('WebGL2 denial (null) and getContext throw keep the other two cards safe and readable without leaking slots', async ({
  browser,
  baseURL,
}) => {
  for (const mode of ['null', 'throw'] as const) {
    const denyCtx = await browser.newContext({
      baseURL,
      viewport: { width: 1366, height: 840 },
      reducedMotion: 'no-preference',
      colorScheme: 'light',
    });
    await emulateCapableDesktopHardware(denyCtx);
    try {
      const page = await denyCtx.newPage();
      await page.addInitScript((failureMode) => {
        const orig = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (
          this: HTMLCanvasElement,
          type: string,
          ...rest: unknown[]
        ) {
          if (type === 'webgl2' && this.closest('[data-project-slug="glasses-ecommerce"]')) {
            if (failureMode === 'throw') throw new Error('Simulated getContext failure');
            return null;
          }
          return Reflect.apply(orig, this, [type, ...rest]);
        } as typeof HTMLCanvasElement.prototype.getContext;
      }, mode);
      const probe = await installRetentionProbe(page);
      await page.goto('/', { waitUntil: 'networkidle' });
      await waitForSettled3D(page, 'hybrid-graphrag-agent-platform', 300);

      const glassesStage = page.locator('[data-project-slug="glasses-ecommerce"] [data-preview-state]');
      await glassesStage.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await expect(glassesStage, mode).toHaveAttribute('data-preview-state', 'failed');
      await expect(glassesStage.locator('img')).toBeVisible();
      await expect(glassesStage.locator(':scope > div:has(img)')).toHaveCSS('opacity', '1');

      await waitForSettled3D(page, 'reactivities', 300);
      expect((await probe.snapshot()).liveProjectContexts, mode).toBe(2);
      await probe.assertZeroErrors();
      await probe.cleanup();
    } finally {
      await denyCtx.close();
    }
  }
});

test('forced context loss (active and retained offscreen) locks economy and keeps the other two cards safe and readable', async ({
  browser,
  baseURL,
}) => {
  // Forced context loss when ACTIVE (Reactivities) and when RETAINED OFFSCREEN (GraphRAG) with 3 scenes held.
  for (const target of ['reactivities', 'hybrid-graphrag-agent-platform'] as const) {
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
    await emulateCapableDesktopHardware(ctx);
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
    await emulateCapableDesktopHardware(ctx);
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
    await emulateCapableDesktopHardware(ctx);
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
    await emulateCapableDesktopHardware(ctx);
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

async function createDelayedDrainPage(browser: Browser, baseURL: string | undefined) {
  const ctx = await browser.newContext({
    baseURL,
    viewport: { width: 1366, height: 1900 },
    deviceScaleFactor: 1,
    reducedMotion: 'no-preference',
    colorScheme: 'light',
  });
  await emulateCapableDesktopHardware(ctx);
  const page = await ctx.newPage();
  const probe = await installRetentionProbe(page);
  await page.addInitScript(() => {
    let hidden = false;
    Object.defineProperty(document, 'hidden', { get: () => hidden, configurable: true });
    const pending: (() => void)[] = [];
    const tracked = new Set<WebGL2RenderingContext>();
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    const origGetExtension = WebGL2RenderingContext.prototype.getExtension;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...rest: unknown[]
    ) {
      const gl = Reflect.apply(origGetContext, this, [type, ...rest]);
      if (type === 'webgl2' && gl instanceof WebGL2RenderingContext && this.closest('#projects [data-preview-state]')) {
        tracked.add(gl);
      }
      return gl;
    } as typeof HTMLCanvasElement.prototype.getContext;
    WebGL2RenderingContext.prototype.getExtension = function (this: WebGL2RenderingContext, name: string) {
      const real = Reflect.apply(origGetExtension, this, [name]) as WEBGL_lose_context | null;
      if (name !== 'WEBGL_lose_context' || !tracked.has(this) || !real) return real;
      return {
        loseContext() {
          pending.push(() => real.loseContext());
        },
        restoreContext() {
          real.restoreContext();
        },
      };
    } as typeof WebGL2RenderingContext.prototype.getExtension;
    (window as unknown as Record<string, unknown>).__drainHarness = {
      setHidden(next: boolean) {
        hidden = next;
        document.dispatchEvent(new Event('visibilitychange'));
      },
      pendingCount: () => pending.length,
      releaseOne() {
        pending.shift()?.();
      },
      flushAll() {
        while (pending.length) pending.shift()?.();
      },
      states: () =>
        [...document.querySelectorAll('#projects [data-preview-state]')].map(
          (el) => el.getAttribute('data-preview-state') ?? ''
        ),
    };
  });
  await page.goto('/', { waitUntil: 'networkidle' });
  await page
    .locator('#projects [data-preview-state]')
    .nth(1)
    .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          (window as unknown as { __drainHarness: { states: () => string[] } }).__drainHarness
            .states()
            .filter((s) => s === 'ready').length
        ),
      { timeout: 15000 }
    )
    .toBe(3);
  return { ctx, page, probe };
}

test('delayed GPU context loss never exceeds budget and recovers all 3 scenes past 250ms', async ({
  browser,
  baseURL,
}) => {
  // Scenario 1: Release 1 of 3 delayed contexts -> strictly 1 new scene acquires (peak === 3, never 4–5).
  {
    const { ctx, page, probe } = await createDelayedDrainPage(browser, baseURL);
    try {
      await page.evaluate(() =>
        (window as unknown as { __drainHarness: { setHidden: (v: boolean) => void } }).__drainHarness.setHidden(true)
      );
      await expect
        .poll(() =>
          page.evaluate(() => (window as unknown as { __drainHarness: { pendingCount: () => number } }).__drainHarness.pendingCount())
        )
        .toBe(3);

      await page.evaluate(() =>
        (window as unknown as { __drainHarness: { setHidden: (v: boolean) => void } }).__drainHarness.setHidden(false)
      );
      await expect
        .poll(() =>
          page.evaluate(() =>
            (window as unknown as { __drainHarness: { states: () => string[] } }).__drainHarness
              .states()
              .filter((s) => s === 'loading').length
          )
        )
        .toBe(3);

      // Release ONLY 1 draining context; poll until exactly 1 new scene completes while 2 stay queued.
      await page.evaluate(() =>
        (window as unknown as { __drainHarness: { releaseOne: () => void } }).__drainHarness.releaseOne()
      );
      await expect
        .poll(
          async () => {
            const snap = await probe.snapshot();
            const states = await page.evaluate(() =>
              (window as unknown as { __drainHarness: { states: () => string[] } }).__drainHarness.states()
            );
            return {
              ready: states.filter((s) => s === 'ready').length,
              loading: states.filter((s) => s === 'loading').length,
              failed: states.filter((s) => s === 'failed').length,
              live: snap.liveProjectContexts,
              created: snap.totalProjectContextsCreated,
              peak: snap.peakLiveProjectContexts,
            };
          },
          { timeout: 10000 }
        )
        .toEqual({ ready: 1, loading: 2, failed: 0, live: 3, created: 4, peak: 3 });

      // Hold the remaining 2 draining contexts for 400ms more: peak stays 3, no extra creation or failure.
      await page.waitForTimeout(400);
      const midSnap = await probe.snapshot();
      expect(midSnap.peakLiveProjectContexts).toBe(3);
      expect(midSnap.totalProjectContextsCreated).toBe(4);
      expect(midSnap.liveProjectContexts).toBe(3);

      // Flush remaining 2 contexts -> all 3 recover cleanly to ready with peak === 3.
      await page.evaluate(() =>
        (window as unknown as { __drainHarness: { flushAll: () => void } }).__drainHarness.flushAll()
      );
      await expect
        .poll(
          async () => {
            const snap = await probe.snapshot();
            const states = await page.evaluate(() =>
              (window as unknown as { __drainHarness: { states: () => string[] } }).__drainHarness.states()
            );
            return {
              ready: states.filter((s) => s === 'ready').length,
              live: snap.liveProjectContexts,
              created: snap.totalProjectContextsCreated,
              peak: snap.peakLiveProjectContexts,
            };
          },
          { timeout: 10000 }
        )
        .toEqual({ ready: 3, live: 3, created: 6, peak: 3 });

      await probe.assertZeroErrors();
      await probe.cleanup();
    } finally {
      await ctx.close();
    }
  }

  // Scenario 2: GPU holds all 3 draining contexts for 600ms (> old 250ms timeout) -> zero failed cards, full recovery on flush.
  {
    const { ctx, page, probe } = await createDelayedDrainPage(browser, baseURL);
    try {
      await page.evaluate(() =>
        (window as unknown as { __drainHarness: { setHidden: (v: boolean) => void } }).__drainHarness.setHidden(true)
      );
      await expect
        .poll(() =>
          page.evaluate(() => (window as unknown as { __drainHarness: { pendingCount: () => number } }).__drainHarness.pendingCount())
        )
        .toBe(3);

      await page.evaluate(() =>
        (window as unknown as { __drainHarness: { setHidden: (v: boolean) => void } }).__drainHarness.setHidden(false)
      );
      await expect
        .poll(() =>
          page.evaluate(() =>
            (window as unknown as { __drainHarness: { states: () => string[] } }).__drainHarness
              .states()
              .filter((s) => s === 'loading').length
          )
        )
        .toBe(3);

      // Hold 600ms (exceeds old 250ms drainWaitMs): must remain loading with 0 failed and peak === 3.
      await page.waitForTimeout(600);
      const heldStates = await page.evaluate(() =>
        (window as unknown as { __drainHarness: { states: () => string[] } }).__drainHarness.states()
      );
      expect(heldStates.filter((s) => s === 'failed')).toHaveLength(0);
      expect((await probe.snapshot()).peakLiveProjectContexts).toBe(3);

      await page.evaluate(() =>
        (window as unknown as { __drainHarness: { flushAll: () => void } }).__drainHarness.flushAll()
      );
      await expect
        .poll(
          async () => {
            const snap = await probe.snapshot();
            const states = await page.evaluate(() =>
              (window as unknown as { __drainHarness: { states: () => string[] } }).__drainHarness.states()
            );
            return {
              ready: states.filter((s) => s === 'ready').length,
              live: snap.liveProjectContexts,
              peak: snap.peakLiveProjectContexts,
            };
          },
          { timeout: 10000 }
        )
        .toEqual({ ready: 3, live: 3, peak: 3 });

      await probe.assertZeroErrors();
      await probe.cleanup();
    } finally {
      await ctx.close();
    }
  }
});

test('GPU remaining busy past real 12s deadline defers cleanly to poster without permanent failure and recovers on next trigger', async ({
  browser,
  baseURL,
}) => {
  const { ctx, page, probe } = await createDelayedDrainPage(browser, baseURL);
  try {
    await page.evaluate(() =>
      (window as unknown as { __drainHarness: { setHidden: (v: boolean) => void } }).__drainHarness.setHidden(true)
    );
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __drainHarness: { pendingCount: () => number } }).__drainHarness.pendingCount())
      )
      .toBe(3);

    await page.evaluate(() =>
      (window as unknown as { __drainHarness: { setHidden: (v: boolean) => void } }).__drainHarness.setHidden(false)
    );
    await expect
      .poll(() =>
        page.evaluate(() =>
          (window as unknown as { __drainHarness: { states: () => string[] } }).__drainHarness
            .states()
            .filter((s) => s === 'loading').length
        )
      )
      .toBe(3);

    // Wait past the real 12s LOAD_TIMEOUT_MS without flushing: all 3 cards defer cleanly to poster (0 failed).
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            (window as unknown as { __drainHarness: { states: () => string[] } }).__drainHarness.states()
          ),
        { timeout: 15500 }
      )
      .toEqual(['poster', 'poster', 'poster']);
    expect((await probe.snapshot()).projectCanvasesInDom).toBe(0);
    for (const slug of PROJECT_3D_SLUGS) {
      const stage = page.locator(`[data-project-slug="${slug}"] [data-preview-state]`);
      await expect(stage.locator(':scope > [class*="loader"]')).toHaveCSS('opacity', '0');
      await expect(stage.locator(':scope > div:has(img)')).toHaveCSS('opacity', '1');
    }

    // GPU recovers now -> scrolling away (all 3 offscreen) and back clears transient busy defer and restores all 3!
    await page.evaluate(() =>
      (window as unknown as { __drainHarness: { flushAll: () => void } }).__drainHarness.flushAll()
    );
    await expect.poll(async () => (await probe.snapshot()).liveProjectContexts, { timeout: 5000 }).toBe(0);

    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await page.waitForFunction(() =>
      [...document.querySelectorAll('#projects [data-preview-state]')].every(
        (el) => el.getAttribute('data-in-view') === 'false'
      )
    );
    await page
      .locator('#projects [data-preview-state]')
      .nth(1)
      .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));

    await expect
      .poll(
        async () => {
          const snap = await probe.snapshot();
          const states = await page.evaluate(() =>
            (window as unknown as { __drainHarness: { states: () => string[] } }).__drainHarness.states()
          );
          return {
            ready: states.filter((s) => s === 'ready').length,
            live: snap.liveProjectContexts,
            peak: snap.peakLiveProjectContexts,
          };
        },
        { timeout: 15000 }
      )
      .toEqual({ ready: 3, live: 3, peak: 3 });

    await probe.assertZeroErrors();
    await probe.cleanup();
  } finally {
    await ctx.close();
  }
});

test('economy lock from 3-scene context loss survives reduced-motion toggle on same Home and resets after leaving Home', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext({
    baseURL,
    viewport: { width: 1366, height: 840 },
    deviceScaleFactor: 1,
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
    expect((await probe.snapshot()).liveProjectContexts).toBe(3);

    // Trigger real context loss on Reactivities while holding 3 scenes -> locks economy.
    expect(await probe.forceContextLoss('reactivities')).toBe(true);
    await expect(page.locator('[data-project-slug="reactivities"] [data-preview-state]')).toHaveAttribute(
      'data-preview-state',
      'failed',
      { timeout: 5000 }
    );

    // Visit surviving cards and scroll away to Contact -> 0 canvases (locked to economy).
    await waitForSettled3D(page, 'hybrid-graphrag-agent-platform', 250);
    await waitForSettled3D(page, 'glasses-ecommerce', 250);
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await expect.poll(async () => (await probe.snapshot()).liveProjectContexts, { timeout: 5000 }).toBe(0);
    expect((await probe.snapshot()).projectCanvasesInDom).toBe(0);

    // Toggle prefers-reduced-motion ON then OFF on the SAME Home page -> economy lock MUST survive!
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForTimeout(350);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForTimeout(350);

    await waitForSettled3D(page, 'hybrid-graphrag-agent-platform', 250);
    await waitForSettled3D(page, 'glasses-ecommerce', 250);
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await expect.poll(async () => (await probe.snapshot()).liveProjectContexts, { timeout: 5000 }).toBe(0);
    expect((await probe.snapshot()).projectCanvasesInDom).toBe(0);

    // Leave Home (/uses) and return to Home (/) -> session lock resets so all 3 desktop scenes retain again!
    await page.locator('aside nav a[href="/uses"]').click();
    await page.waitForURL('**/uses', { waitUntil: 'networkidle' });
    await page.locator('aside a[href="/"]').first().click();
    await page.waitForURL(/\/$/, { waitUntil: 'networkidle' });

    for (const slug of PROJECT_3D_SLUGS) {
      await waitForSettled3D(page, slug, 300);
    }
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await page.waitForTimeout(500);
    const afterReturn = await probe.snapshot();
    expect(afterReturn.liveProjectContexts).toBe(3);
    expect(afterReturn.projectCanvasesInDom).toBe(3);

    await probe.assertZeroErrors();
    await probe.cleanup();
  } finally {
    await ctx.close();
  }
});
