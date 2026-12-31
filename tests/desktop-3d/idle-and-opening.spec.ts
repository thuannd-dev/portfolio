import { expect, test } from '@playwright/test';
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
  colorScheme: 'dark',
});

test('desktop retention pauses below 25%, resumes mid-opening without hidden-time jump, and never replays completed opening', async ({
  page,
}) => {
  await emulateCapableDesktopHardware(page);
  const probe = await installRetentionProbe(page);
  try {
    await page.goto('/', { waitUntil: 'networkidle' });
    const slug = 'hybrid-graphrag-agent-platform';
    const stage = page.locator(`#projects article[data-project-slug="${slug}"] [data-preview-state]`);
    const backdrop = stage.locator('[data-backdrop-device="laptop"]');

    // 1. Scroll so only ~12% of GraphRAG is visible (below 25% reveal threshold): draws frame 1 then rests.
    await stage.evaluate((el) => {
      const r = el.getBoundingClientRect();
      window.scrollBy({ top: r.top - window.innerHeight + Math.round(r.height * 0.12), behavior: 'instant' });
    });
    await expect(stage).toHaveAttribute('data-preview-state', 'ready', { timeout: 15000 });
    await expect(backdrop).toHaveAttribute('data-visible', 'false');
    const beforeIdle = (await probe.snapshot()).contextsBySlug[slug][0];
    const initialCanvasId = beforeIdle.canvasId;
    await page.waitForTimeout(1100);
    const afterIdle = (await probe.snapshot()).contextsBySlug[slug][0];
    expect(afterIdle.drawCalls).toBe(beforeIdle.drawCalls);

    // 2. Scroll away before ever reaching 25%: desktop keeps the already-drawn canvas & 0 draws offscreen.
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    const offscreenStart = (await probe.snapshot()).contextsBySlug[slug][0];
    expect(offscreenStart.canvasId).toBe(initialCanvasId);
    expect(offscreenStart.lost).toBe(false);
    await page.mouse.move(200, 200);
    await page.mouse.move(900, 500);
    await page.waitForTimeout(1100);
    const offscreenEnd = (await probe.snapshot()).contextsBySlug[slug][0];
    expect(offscreenEnd.drawCalls, 'zero offscreen draws even when moving mouse').toBe(offscreenStart.drawCalls);

    // 3. Center GraphRAG (>=25% visible) to start opening, then scroll away mid-opening (~180ms) for 1500ms!
    await stage.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(backdrop).toHaveAttribute('data-visible', 'true');
    await page.waitForTimeout(180);
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    const midOpeningPaused = (await probe.snapshot()).contextsBySlug[slug][0];
    expect(midOpeningPaused.canvasId).toBe(initialCanvasId);
    await page.waitForTimeout(1500);
    const midOpeningAfterHidden = (await probe.snapshot()).contextsBySlug[slug][0];
    expect(midOpeningAfterHidden.drawCalls, 'paused mid-opening must not draw while hidden').toBe(
      midOpeningPaused.drawCalls
    );

    // 4. Return to GraphRAG: opening MUST continue smoothly (>3 frames, NOT skipped by 1500ms hidden wait!), then stop.
    await stage.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect
      .poll(async () => (await probe.snapshot()).contextsBySlug[slug][0].frames, { timeout: 5000 })
      .toBeGreaterThan(midOpeningAfterHidden.frames + 3);
    await page.waitForTimeout(1600);
    const settled = (await probe.snapshot()).contextsBySlug[slug][0];
    await page.waitForTimeout(1100);
    expect((await probe.snapshot()).contextsBySlug[slug][0].drawCalls, '0 draws after opening completes').toBe(
      settled.drawCalls
    );

    // 5. Scroll away and back again after completion: same canvas, no opening replay (at most 1-2 refresh frames, then 0 draws).
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(250);
    await stage.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForTimeout(350);
    const afterReturn = (await probe.snapshot()).contextsBySlug[slug][0];
    expect(afterReturn.canvasId).toBe(initialCanvasId);
    expect(afterReturn.frames - settled.frames).toBeLessThanOrEqual(3);
    await page.waitForTimeout(1100);
    expect((await probe.snapshot()).contextsBySlug[slug][0].drawCalls).toBe(afterReturn.drawCalls);

    await probe.assertZeroErrors();
  } finally {
    await probe.cleanup();
  }
});

test('tall card uses 10% threshold on short desktop viewport; all 3 offscreen scenes do 0 draws for 1100ms with mouse motion, then tilt on return', async ({
  page,
}) => {
  await emulateCapableDesktopHardware(page);
  const probe = await installRetentionProbe(page);
  try {
    // 1. Short desktop viewport (1366x420) where Glasses (620px) exceeds 80% of 420px (336px) -> 10% threshold.
    await page.setViewportSize({ width: 1366, height: 420 });
    await page.goto('/', { waitUntil: 'networkidle' });
    const phones = page.locator('#projects article[data-project-slug="glasses-ecommerce"] [data-preview-state]');
    const backdrop = phones.locator('[data-backdrop-device="phones"]');

    const scrollToFraction = (frac: number) =>
      phones.evaluate((el, f) => {
        const r = el.getBoundingClientRect();
        window.scrollBy({ top: r.top - window.innerHeight + Math.round(r.height * f), behavior: 'instant' });
        const next = el.getBoundingClientRect();
        const vis = Math.max(0, Math.min(next.bottom, window.innerHeight) - Math.max(next.top, 0));
        return { height: next.height, ratio: vis / next.height };
      }, frac);

    const at7 = await scrollToFraction(0.075);
    expect(at7.height).toBeGreaterThan(420 * 0.8);
    expect(at7.ratio).toBeLessThan(0.095);
    await expect(phones).toHaveAttribute('data-preview-state', 'ready', { timeout: 15000 });
    await expect(backdrop).toHaveAttribute('data-visible', 'false');
    const drawsAt7 = (await probe.snapshot()).contextsBySlug['glasses-ecommerce'][0].drawCalls;
    await page.waitForTimeout(1000);
    expect((await probe.snapshot()).contextsBySlug['glasses-ecommerce'][0].drawCalls).toBe(drawsAt7);

    const at14 = await scrollToFraction(0.14);
    expect(at14.ratio).toBeGreaterThanOrEqual(0.11);
    expect(at14.ratio).toBeLessThan(0.22);
    await expect(backdrop).toHaveAttribute('data-visible', 'true');
    await expect
      .poll(async () => (await probe.snapshot()).contextsBySlug['glasses-ecommerce'][0].frames, { timeout: 5000 })
      .toBeGreaterThan(2);

    // 2. Restore 1366x840, settle all 3 scenes, scroll to Contact -> 0 draws across ALL 3 for 1100ms even while moving mouse!
    await page.setViewportSize({ width: 1366, height: 840 });
    for (const slug of PROJECT_3D_SLUGS) {
      await waitForSettled3D(page, slug, 1700);
    }

    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    // Wait for IntersectionObserver + two RAFs after going offscreen.
    await page.waitForFunction(() =>
      [...document.querySelectorAll('#projects [data-preview-state]')].every(
        (el) => el.getAttribute('data-in-view') === 'false'
      )
    );
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

    const offStart = await probe.snapshot();
    expect(offStart.liveProjectContexts).toBe(3);
    const startDraws = Object.fromEntries(
      PROJECT_3D_SLUGS.map((s) => [s, offStart.contextsBySlug[s][0].drawCalls])
    );

    // Sweep mouse across viewport for 1100ms while all 3 cards are offscreen.
    for (let i = 0; i < 11; i++) {
      await page.mouse.move(120 + i * 100, 150 + (i % 4) * 140);
      await page.waitForTimeout(105);
    }
    const offEnd = await probe.snapshot();
    for (const slug of PROJECT_3D_SLUGS) {
      expect(offEnd.contextsBySlug[slug][0].drawCalls, `${slug} offscreen draws`).toBe(startDraws[slug]);
    }

    // 3. Return to GraphRAG: mouse movement drives live tilt (>0 draws), then settles back to 0 draws when mouse stops.
    await waitForSettled3D(page, 'hybrid-graphrag-agent-platform', 300);
    const beforeTilt = (await probe.snapshot()).contextsBySlug['hybrid-graphrag-agent-platform'][0].drawCalls;
    await page.mouse.move(180, 220);
    await page.mouse.move(1120, 600);
    await expect
      .poll(async () => (await probe.snapshot()).contextsBySlug['hybrid-graphrag-agent-platform'][0].drawCalls)
      .toBeGreaterThan(beforeTilt);
    // Let the damped tilt spring settle (~2.2s), then verify 0 draws over 1100ms at rest.
    await page.waitForTimeout(2400);
    const afterTiltRest = (await probe.snapshot()).contextsBySlug['hybrid-graphrag-agent-platform'][0].drawCalls;
    await page.waitForTimeout(1100);
    expect((await probe.snapshot()).contextsBySlug['hybrid-graphrag-agent-platform'][0].drawCalls).toBe(
      afterTiltRest
    );

    await probe.assertZeroErrors();
  } finally {
    await probe.cleanup();
  }
});
