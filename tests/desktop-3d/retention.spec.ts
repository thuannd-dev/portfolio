import { expect, test } from '@playwright/test';
import {
  measureGlassesScreens,
  measureGraphRagScreen,
  measureReactivitiesScreen,
} from '../e2e/helpers/device-screen-projection';
import {
  assertCanvasNonBlank,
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
    // On a capable host (deviceMemory >= 4 or omitted, hardwareConcurrency >= 4), all 3 stay live simultaneously.
    const hostEligible =
      (signals.hardwareConcurrency === undefined || signals.hardwareConcurrency >= 4) &&
      (signals.deviceMemory === null || signals.deviceMemory >= 4);
    if (process.env.CI && !hostEligible) {
      expect(snap.liveProjectContexts, `Weak CI host economy fallback: ${JSON.stringify(signals)}`).toBeLessThanOrEqual(2);
      await probe.assertZeroErrors();
      return;
    }
    expect(hostEligible, `Host hardware signals must qualify for desktop retention: ${JSON.stringify(signals)}`).toBe(true);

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

test('returning from Contact (reverse) and Home (forward) keeps all 3 scenes across 1000ms RAF frames with zero poster flash or blank frames', async ({
  page,
}) => {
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

    // 1. Scroll to bottom (Contact), wait 850ms, return in REVERSE order and audit every RAF for 1000ms.
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await page.waitForTimeout(850);
    const awaySnap = await probe.snapshot();
    expect(awaySnap.liveProjectContexts).toBe(3);
    expect(awaySnap.projectCanvasesInDom).toBe(3);

    for (const slug of [...PROJECT_3D_SLUGS].reverse()) {
      const frames = await probe.sampleReturn(slug, 1000);
      expect(frames.length, `${slug} reverse return RAF count`).toBeGreaterThan(10);
      for (const frame of frames) {
        expect(frame.stage, `${slug} t=${frame.t} ${frame.phase}`).toBe('ready');
        expect(frame.canvasId, `${slug} canvasId`).toBe(initialIds[slug].canvasId);
        expect(frame.contextId, `${slug} contextId`).toBe(initialIds[slug].contextId);
        expect(frame.alive, `${slug} alive`).toBe(true);
        expect(frame.liveProjectContexts, `${slug} liveContexts`).toBe(3);
        expect(frame.poster?.opacity ?? 1, `${slug} poster opacity`).toBeLessThanOrEqual(0.01);
        expect(frame.loader?.opacity ?? 1, `${slug} loader opacity`).toBeLessThanOrEqual(0.01);
        expect(frame.device?.opacity ?? 0, `${slug} device opacity`).toBeGreaterThanOrEqual(0.99);
      }
      // Capture a short screenshot series to confirm no blank/cleared backbuffer frames on return.
      const canvas = page.locator(`#projects article[data-project-slug="${slug}"] canvas`);
      for (let shot = 0; shot < 3; shot++) {
        await assertCanvasNonBlank(canvas);
        await page.waitForTimeout(100);
      }
    }

    // 2. Scroll to top of Home, then return in FORWARD order.
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(450);
    for (const slug of PROJECT_3D_SLUGS) {
      const frames = await probe.sampleReturn(slug, 350);
      for (const frame of frames) {
        expect(frame.stage, `${slug} forward t=${frame.t}`).toBe('ready');
        expect(frame.canvasId).toBe(initialIds[slug].canvasId);
        expect(frame.contextId).toBe(initialIds[slug].contextId);
        expect(frame.alive).toBe(true);
        expect(frame.poster?.opacity ?? 1).toBeLessThanOrEqual(0.01);
        expect(frame.device?.opacity ?? 0).toBeGreaterThanOrEqual(0.99);
      }
    }

    const finalSnap = await probe.snapshot();
    expect(finalSnap.stageMutations, 'zero stage churn during retained return').toEqual([]);
    expect(finalSnap.canvasMutations, 'zero canvas replacements during retained return').toEqual([]);
    expect(probe.count3dRequests(), 'zero extra 3D asset downloads').toBe(requestsAfterWarm);
    await probe.assertZeroErrors();
  } finally {
    await probe.cleanup();
  }
});

test('10 instant and mouse-wheel cycles across all 3 cards preserve exact context IDs with zero new grants or asset fetches', async ({
  page,
}) => {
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
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'deviceMemory', { value: 8, configurable: true });
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8, configurable: true });
  });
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
