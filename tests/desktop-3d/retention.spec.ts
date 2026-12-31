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

test.use({
  viewport: { width: 1366, height: 840 },
  deviceScaleFactor: 1,
  reducedMotion: 'no-preference',
  colorScheme: 'light',
});

test('real desktop host signals qualify for desktop retention and open all three unique scenes cleanly', async ({
  page,
}) => {
  const probe = await installRetentionProbe(page);
  try {
    await page.goto('/', { waitUntil: 'networkidle' });

    const signals = await page.evaluate(() => {
      const nav = navigator as Navigator & { deviceMemory?: number };
      return {
        desktopMedia: window.matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine)').matches,
        viewport: `${window.innerWidth}x${window.innerHeight}`,
        dpr: window.devicePixelRatio,
        hardwareConcurrency: nav.hardwareConcurrency,
        deviceMemory: nav.deviceMemory ?? null,
      };
    });
    expect(signals.desktopMedia, JSON.stringify(signals)).toBe(true);
    expect(signals.viewport).toBe('1366x840');
    expect(signals.dpr).toBe(1);

    // Top of Home must not preload any project 3D chunks, GLBs, or phone screens.
    expect(probe.requests.filter((r) => r.category === 'chunk' || r.category === 'glb' || r.category === 'phone-screen')).toEqual([]);
    expect((await probe.snapshot()).liveProjectContexts).toBe(0);

    // Open all 3 projects sequentially.
    for (const slug of PROJECT_3D_SLUGS) {
      await waitForSettled3D(page, slug, 1700);
    }

    const snap = await probe.snapshot();
    // Native environment check (works both locally and on CI without hardware overrides):
    // capable hosts must retain all 3 scenes; weak hosts (<4 cores or <4 GiB) must use economy
    // and release to 0 contexts when scrolled away to Contact.
    const hostEligible =
      (signals.hardwareConcurrency === undefined || signals.hardwareConcurrency >= 4) &&
      (signals.deviceMemory === null || signals.deviceMemory >= 4);
    if (!hostEligible) {
      expect(snap.peakLiveProjectContexts, `Weak host economy cap: ${JSON.stringify(signals)}`).toBeLessThanOrEqual(2);
      expect(snap.liveProjectContexts, `Weak host live contexts: ${JSON.stringify(signals)}`).toBeLessThanOrEqual(2);
      await page.evaluate(() =>
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
      );
      await expect
        .poll(async () => (await probe.snapshot()).liveProjectContexts, { timeout: 5000 })
        .toBe(0);
      expect((await probe.snapshot()).projectCanvasesInDom).toBe(0);
      await probe.assertZeroErrors();
      return;
    }

    expect(snap.liveProjectContexts).toBe(3);
    expect(snap.totalProjectContextsCreated).toBe(3);
    expect(snap.peakLiveProjectContexts).toBe(3);
    expect(snap.projectCanvasesInDom).toBe(3);

    // Each 3D project owns exactly 1 unique canvas & context; laptops share 1 GLB download.
    const canvasIds = new Set<number>();
    const contextIds = new Set<number>();
    for (const slug of PROJECT_3D_SLUGS) {
      const list = snap.contextsBySlug[slug] ?? [];
      expect(list, slug).toHaveLength(1);
      expect(list[0].lost, slug).toBe(false);
      canvasIds.add(list[0].canvasId);
      contextIds.add(list[0].contextId);
    }
    expect(canvasIds.size).toBe(3);
    expect(contextIds.size).toBe(3);
    expect(probe.countByPathname('/models/portfolio/macbook-pro.glb')).toBe(1);
    expect(probe.countByPathname('/models/portfolio/iphone-11.glb')).toBe(1);
    expect(probe.countByPathname('/images/devices/glasses-product.webp')).toBe(1);
    expect(probe.countByPathname('/images/devices/glasses-lenses.webp')).toBe(1);

    // Both laptops keep their own distinct projected screens, Glasses keeps both phones, Study-Hub stays scorecard.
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

    const studyHub = page.locator('#projects [data-device="scorecard"]');
    await expect(studyHub).toHaveCount(1);
    await expect(studyHub.locator('canvas')).toHaveCount(0);

    await probe.assertZeroErrors();
  } finally {
    await probe.cleanup();
  }
});

test('returning from Contact (reverse) and Home (forward) keeps all 3 scenes across 1000ms RAF frames with zero poster flash and rendered projected screens', async ({
  page,
}) => {
  await emulateCapableDesktopHardware(page);
  const probe = await installRetentionProbe(page);
  try {
    await page.goto('/', { waitUntil: 'networkidle' });
    for (const slug of PROJECT_3D_SLUGS) {
      await waitForSettled3D(page, slug, 1500);
    }

    const initialSnap = await probe.snapshot();
    expect(initialSnap.liveProjectContexts).toBe(3);
    const initialIds = Object.fromEntries(
      PROJECT_3D_SLUGS.map((slug) => [
        slug,
        {
          canvasId: initialSnap.contextsBySlug[slug][0].canvasId,
          contextId: initialSnap.contextsBySlug[slug][0].contextId,
        },
      ])
    );
    const requestsAfterWarm = probe.count3dRequests();
    await probe.clearMutations();

    function assertRetainedFrames(
      slug: (typeof PROJECT_3D_SLUGS)[number],
      direction: 'reverse' | 'forward',
      frames: Awaited<ReturnType<typeof probe.sampleReturn>>
    ) {
      expect(frames.length, `${slug} ${direction} return RAF count`).toBeGreaterThan(10);
      for (const frame of frames) {
        expect(frame.stage, `${slug} ${direction} t=${frame.t} ${frame.phase}`).toBe('ready');
        expect(frame.canvasId, `${slug} ${direction} canvasId`).toBe(initialIds[slug].canvasId);
        expect(frame.contextId, `${slug} ${direction} contextId`).toBe(initialIds[slug].contextId);
        expect(frame.alive, `${slug} ${direction} alive`).toBe(true);
        expect(frame.liveProjectContexts, `${slug} ${direction} liveContexts`).toBe(3);
        expect(frame.poster?.opacity ?? 1, `${slug} ${direction} poster opacity`).toBeLessThanOrEqual(0.01);
        expect(frame.loader?.opacity ?? 1, `${slug} ${direction} loader opacity`).toBeLessThanOrEqual(0.01);
        expect(frame.device?.opacity ?? 0, `${slug} ${direction} device opacity`).toBeGreaterThanOrEqual(0.99);
        expect(frame.canvas?.opacity ?? 0, `${slug} ${direction} canvas opacity`).toBeGreaterThanOrEqual(0.99);
        expect(frame.canvas?.visibility, `${slug} ${direction} canvas visibility`).toBe('visible');
        expect(frame.canvas?.display, `${slug} ${direction} canvas display`).not.toBe('none');
        expect(frame.canvas?.width ?? 0, `${slug} ${direction} canvas css width`).toBeGreaterThanOrEqual(312);
        expect(frame.canvas?.height ?? 0, `${slug} ${direction} canvas css height`).toBeGreaterThan(0);
        expect(frame.canvas?.bufferWidth ?? 0, `${slug} ${direction} canvas bufferWidth`).toBeGreaterThan(0);
        expect(frame.canvas?.bufferHeight ?? 0, `${slug} ${direction} canvas bufferHeight`).toBeGreaterThan(0);
      }
    }

    // 1. Scroll to bottom (Contact), wait 850ms, return in REVERSE order and audit every RAF for 1000ms.
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await page.waitForTimeout(850);
    const awaySnap = await probe.snapshot();
    expect(awaySnap.liveProjectContexts).toBe(3);
    expect(awaySnap.projectCanvasesInDom).toBe(3);

    for (const slug of [...PROJECT_3D_SLUGS].reverse()) {
      const frames = await probe.sampleReturn(slug, 1000);
      assertRetainedFrames(slug, 'reverse', frames);
    }

    // 2. Scroll to top of Home, wait 450ms, return in FORWARD order and audit every RAF for 1000ms.
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(450);
    for (const slug of PROJECT_3D_SLUGS) {
      const frames = await probe.sampleReturn(slug, 1000);
      assertRetainedFrames(slug, 'forward', frames);
    }

    // 3. Dedicated early-return visual pass (complementing sync DOM/CSS sampling, per-RAF CSS/buffer
    // checks, and MutationObserver above): scroll away to Contact, then immediately on return
    // (after 1 RAF without a 1000ms wait) verify projected device screens + a settled follow-up shot.
    // Note: Playwright CDP screenshots are inherently asynchronous so they complement, rather than
    // replace, the per-RAF DOM/CSS and MutationObserver frame checks above.
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await page.waitForTimeout(450);
    for (const slug of [...PROJECT_3D_SLUGS].reverse()) {
      await page
        .locator(`#projects article[data-project-slug="${slug}"] [data-preview-state]`)
        .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
      await assertProjectCanvasRendered(page, slug);
      await page.waitForTimeout(120);
      await assertProjectCanvasRendered(page, slug);
    }

    const finalSnap = await probe.snapshot();
    expect(finalSnap.stageMutations, 'zero stage churn during retained return').toEqual([]);
    expect(finalSnap.canvasMutations, 'zero canvas replacements during retained return').toEqual([]);
    expect(probe.count3dRequests(), 'zero extra 3D asset/chunk/wasm downloads').toBe(requestsAfterWarm);
    await probe.assertZeroErrors();
  } finally {
    await probe.cleanup();
  }
});

test('10 instant and mouse-wheel cycles across all 3 cards preserve exact context IDs with zero new grants or asset fetches', async ({
  page,
}) => {
  await emulateCapableDesktopHardware(page);
  const probe = await installRetentionProbe(page);
  try {
    await page.goto('/', { waitUntil: 'networkidle' });
    for (const slug of PROJECT_3D_SLUGS) {
      await waitForSettled3D(page, slug, 500);
    }
    const initialSnap = await probe.snapshot();
    expect(initialSnap.liveProjectContexts).toBe(3);
    const initialIds = Object.fromEntries(
      PROJECT_3D_SLUGS.map((slug) => [slug, initialSnap.contextsBySlug[slug][0].canvasId])
    );
    const requestsAfterWarm = probe.count3dRequests();
    await probe.clearMutations();

    await page.mouse.move(680, 420);
    for (let cycle = 0; cycle < 10; cycle++) {
      if (cycle % 2 === 0) {
        await page.evaluate(() =>
          window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
        );
        await page.waitForTimeout(100);
        for (const slug of [...PROJECT_3D_SLUGS].reverse()) {
          await page
            .locator(`#projects article[data-project-slug="${slug}"] [data-preview-state]`)
            .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
          await page.waitForTimeout(50);
        }
      } else {
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        for (let step = 0; step < 5; step++) {
          await page.mouse.wheel(0, 620);
          await page.waitForTimeout(40);
        }
        for (let step = 0; step < 5; step++) {
          await page.mouse.wheel(0, -620);
          await page.waitForTimeout(40);
        }
      }
      const midSnap = await probe.snapshot();
      expect(midSnap.liveProjectContexts, `cycle ${cycle}`).toBe(3);
      expect(midSnap.totalProjectContextsCreated, `cycle ${cycle} no re-grant`).toBe(3);
      expect(midSnap.projectCanvasesInDom, `cycle ${cycle}`).toBe(3);
      for (const slug of PROJECT_3D_SLUGS) {
        expect(midSnap.contextsBySlug[slug][0].canvasId, `cycle ${cycle} ${slug}`).toBe(initialIds[slug]);
      }
    }

    const finalSnap = await probe.snapshot();
    expect(finalSnap.stageMutations).toEqual([]);
    expect(finalSnap.canvasMutations).toEqual([]);
    expect(probe.count3dRequests()).toBe(requestsAfterWarm);
    await probe.assertZeroErrors();
  } finally {
    await probe.cleanup();
  }
});

test('explicitly capable desktop hardware signals (8 GiB / 8 cores) retain all 3 scenes on return', async ({
  page,
}) => {
  await emulateCapableDesktopHardware(page);
  const probe = await installRetentionProbe(page);
  try {
    await page.goto('/', { waitUntil: 'networkidle' });
    for (const slug of PROJECT_3D_SLUGS) {
      await waitForSettled3D(page, slug, 1500);
    }
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await page.waitForTimeout(700);
    const snap = await probe.snapshot();
    expect(snap.liveProjectContexts).toBe(3);
    expect(snap.totalProjectContextsCreated).toBe(3);
    await probe.assertZeroErrors();
  } finally {
    await probe.cleanup();
  }
});

test('canvas rendered detector passes when healthy, rejects opacity-0 and transparent cleared canvas for exact reasons, and passes again once restored', async ({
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
    await waitForSettled3D(page, 'reactivities', 1750);

    // Ensure the scene is completely idle at rest before mutating.
    const drawsIdleStart = (await probe.snapshot()).contextsBySlug['reactivities'][0].drawCalls;
    await page.waitForTimeout(250);
    expect((await probe.snapshot()).contextsBySlug['reactivities'][0].drawCalls).toBe(drawsIdleStart);

    // 1. Healthy baseline -> PASS.
    await assertProjectCanvasRendered(page, 'reactivities');

    // 2. Mutation A: canvas.style.opacity = '0' -> FAIL on [canvas opacity] AND pixel detector alone rejects it.
    const canvas = page.locator('#projects article[data-project-slug="reactivities"] canvas');
    await canvas.evaluate((el) => {
      (el as HTMLCanvasElement).style.opacity = '0';
    });
    await expect(assertProjectCanvasRendered(page, 'reactivities')).rejects.toThrow(/\[canvas opacity\]/i);
    const hiddenScreen = await measureReactivitiesScreen(canvas);
    expect(hiddenScreen.banner && hiddenScreen.calendar, JSON.stringify(hiddenScreen)).toBe(false);

    // Restore opacity -> PASS.
    await canvas.evaluate((el) => {
      (el as HTMLCanvasElement).style.opacity = '';
    });
    await assertProjectCanvasRendered(page, 'reactivities');

    // 3. Mutation B: transparent cleared WebGL drawing buffer with opacity: 1 and intact size -> FAIL on [screen projection].
    const drawsBeforeClear = (await probe.snapshot()).contextsBySlug['reactivities'][0].drawCalls;
    expect(await probe.clearCardCanvasTransparent('reactivities')).toBe(true);
    expect((await probe.snapshot()).contextsBySlug['reactivities'][0].drawCalls).toBe(drawsBeforeClear);
    const cssWhileCleared = await canvas.evaluate((el) => ({
      opacity: getComputedStyle(el).opacity,
      w: Math.round(el.getBoundingClientRect().width),
      h: Math.round(el.getBoundingClientRect().height),
    }));
    expect(cssWhileCleared.opacity).toBe('1');
    expect(cssWhileCleared.w).toBeGreaterThanOrEqual(312);
    expect(cssWhileCleared.h).toBeGreaterThan(0);

    await expect(assertProjectCanvasRendered(page, 'reactivities')).rejects.toThrow(/\[screen projection\]/i);

    // Restore clean WebGL frame via a real container-width resize round-trip (1024 -> 1366) -> PASS.
    await page.setViewportSize({ width: 1024, height: 840 });
    await expect
      .poll(async () => (await probe.snapshot()).contextsBySlug['reactivities'][0].drawCalls)
      .toBeGreaterThan(drawsBeforeClear);
    await page.setViewportSize({ width: 1366, height: 840 });
    await page.waitForTimeout(200);
    await assertProjectCanvasRendered(page, 'reactivities');

    await probe.assertZeroErrors();
    await probe.cleanup();
  } finally {
    await ctx.close();
  }
});
