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
  colorScheme: 'light',
});

test('mode switches across 1366x1570 and 1024->1023->1024 cap economy at 2 without preloading offscreen cards on upgrade', async ({
  page,
}) => {
  await emulateCapableDesktopHardware(page);
  const probe = await installRetentionProbe(page);
  try {
    // 1. Tall desktop viewport (1366x1570) allows all 3 cards to be live simultaneously.
    await page.setViewportSize({ width: 1366, height: 1570 });
    await page.goto('/', { waitUntil: 'networkidle' });
    for (const slug of PROJECT_3D_SLUGS) {
      await waitForSettled3D(page, slug, 600);
    }
    expect((await probe.snapshot()).liveProjectContexts).toBe(3);

    // 2. Narrow to 1024px (still desktop threshold -> 3 stay live).
    await page.setViewportSize({ width: 1024, height: 1570 });
    await page.waitForTimeout(250);
    expect((await probe.snapshot()).liveProjectContexts).toBe(3);

    // 3. Drop to 1023px (economy): MUST revoke excess to <=2 immediately with no over-cap grants.
    await page.setViewportSize({ width: 1023, height: 1570 });
    await expect.poll(async () => (await probe.snapshot()).liveProjectContexts, { timeout: 5000 }).toBeLessThanOrEqual(2);
    await expect.poll(async () => (await probe.snapshot()).projectCanvasesInDom).toBeLessThanOrEqual(2);
    const afterDowngrade = await probe.snapshot();
    expect(afterDowngrade.totalProjectContextsCreated).toBe(3);

    // 4. Scroll to top in economy -> 0 live contexts, 0 canvases.
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await expect.poll(async () => (await probe.snapshot()).liveProjectContexts, { timeout: 5000 }).toBe(0);
    expect((await probe.snapshot()).projectCanvasesInDom).toBe(0);

    // 5. Return to 1024px desktop while still at top of Home -> must NOT eagerly load non-near cards!
    const createdBeforeUpgrade = (await probe.snapshot()).totalProjectContextsCreated;
    await page.setViewportSize({ width: 1024, height: 840 });
    await page.waitForTimeout(600);
    const afterUpgrade = await probe.snapshot();
    expect(afterUpgrade.liveProjectContexts).toBe(0);
    expect(afterUpgrade.totalProjectContextsCreated).toBe(createdBeforeUpgrade);

    await probe.assertZeroErrors();
  } finally {
    await probe.cleanup();
  }
});

test('mobile 390x844 DPR 2, coarse pointer, low hardware, and 311/312px stage threshold follow economy rules', async ({
  browser,
  baseURL,
}) => {
  // 1. Mobile 390x844 DPR 2 touch auto-selects economy and drops to 0 canvases when scrolled away.
  const mobileCtx = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'no-preference',
    colorScheme: 'light',
  });
  try {
    const page = await mobileCtx.newPage();
    const probe = await installRetentionProbe(page);
    await page.goto('/', { waitUntil: 'networkidle' });
    await waitForSettled3D(page, 'glasses-ecommerce', 400);
    expect((await probe.snapshot()).liveProjectContexts).toBe(1);
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await expect.poll(async () => (await probe.snapshot()).liveProjectContexts, { timeout: 5000 }).toBe(0);
    expect((await probe.snapshot()).projectCanvasesInDom).toBe(0);
    await probe.assertZeroErrors();
    await probe.cleanup();
  } finally {
    await mobileCtx.close();
  }

  // 2. Low hardwareConcurrency (2) and low deviceMemory (2) downgrade capable desktop viewport to economy.
  for (const hardware of [
    { name: 'low-cores', deviceMemory: 8, hardwareConcurrency: 2 },
    { name: 'low-ram', deviceMemory: 2, hardwareConcurrency: 8 },
  ] as const) {
    const ctx = await browser.newContext({
      baseURL,
      viewport: { width: 1366, height: 840 },
      reducedMotion: 'no-preference',
      colorScheme: 'light',
    });
    try {
      const page = await ctx.newPage();
      await page.addInitScript((hw) => {
        Object.defineProperty(navigator, 'deviceMemory', { value: hw.deviceMemory, configurable: true });
        Object.defineProperty(navigator, 'hardwareConcurrency', { value: hw.hardwareConcurrency, configurable: true });
      }, hardware);
      const probe = await installRetentionProbe(page);
      await page.goto('/', { waitUntil: 'networkidle' });
      for (const slug of PROJECT_3D_SLUGS) {
        await waitForSettled3D(page, slug, 300);
      }
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
      await expect
        .poll(async () => (await probe.snapshot()).liveProjectContexts, { timeout: 5000 })
        .toBe(0);
      expect((await probe.snapshot()).peakLiveProjectContexts, hardware.name).toBeLessThanOrEqual(2);
      await probe.assertZeroErrors();
      await probe.cleanup();
    } finally {
      await ctx.close();
    }
  }

  // 3. Stage width boundary: 311px (viewport 359px - 48px px-6) stays poster; 312px (viewport 360px) mounts 3D.
  const narrowCtx = await browser.newContext({
    baseURL,
    viewport: { width: 359, height: 844 },
    reducedMotion: 'no-preference',
    colorScheme: 'light',
  });
  try {
    const page = await narrowCtx.newPage();
    const probe = await installRetentionProbe(page);
    await page.goto('/', { waitUntil: 'networkidle' });
    const stage = page.locator('#projects article[data-project-slug="glasses-ecommerce"] [data-preview-state]');
    await stage.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForTimeout(400);
    const width311 = await stage.evaluate((el) => Math.round(el.getBoundingClientRect().width));
    expect(width311).toBe(311);
    await expect(stage).toHaveAttribute('data-preview-state', 'poster');
    expect((await probe.snapshot()).liveProjectContexts).toBe(0);

    await page.setViewportSize({ width: 360, height: 844 });
    await stage.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(stage).toHaveAttribute('data-preview-state', 'ready', { timeout: 15000 });
    const width312 = await stage.evaluate((el) => Math.round(el.getBoundingClientRect().width));
    expect(width312).toBe(312);
    expect((await probe.snapshot()).liveProjectContexts).toBe(1);
    await probe.assertZeroErrors();
    await probe.cleanup();
  } finally {
    await narrowCtx.close();
  }
});
