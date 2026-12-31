import { chromium, expect, test } from '@playwright/test';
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

test('reduced motion, forced colors, and Save-Data release all 3 scenes to 0 contexts and re-enable only eligible cards', async ({
  page,
}) => {
  await emulateCapableDesktopHardware(page);
  await page.addInitScript(() => {
    const conn = Object.assign(new EventTarget(), { saveData: false });
    Object.defineProperty(navigator, 'connection', { value: conn, configurable: true });
    window.addEventListener('test-set-save-data', (ev) => {
      conn.saveData = Boolean((ev as CustomEvent).detail);
      conn.dispatchEvent(new Event('change'));
    });
  });

  const probe = await installRetentionProbe(page);
  try {
    await page.goto('/', { waitUntil: 'networkidle' });

    async function warmAllThree() {
      for (const slug of PROJECT_3D_SLUGS) {
        await waitForSettled3D(page, slug, 200);
      }
      expect((await probe.snapshot()).liveProjectContexts).toBe(3);
    }

    // 1. Reduced motion -> 0 contexts; restoring only initializes currently visible Reactivities (1 context).
    await warmAllThree();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(async () => (await probe.snapshot()).liveProjectContexts).toBe(0);
    expect((await probe.snapshot()).projectCanvasesInDom).toBe(0);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await waitForSettled3D(page, 'reactivities', 200);
    expect((await probe.snapshot()).liveProjectContexts).toBe(1);

    // 2. Forced colors -> 0 contexts; restoring only initializes visible card.
    await warmAllThree();
    await page.emulateMedia({ forcedColors: 'active' });
    await expect.poll(async () => (await probe.snapshot()).liveProjectContexts).toBe(0);
    await page.emulateMedia({ forcedColors: 'none' });
    await waitForSettled3D(page, 'reactivities', 200);
    expect((await probe.snapshot()).liveProjectContexts).toBe(1);

    // 3. Save-Data -> 0 contexts; restoring only initializes visible card.
    await warmAllThree();
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('test-set-save-data', { detail: true })));
    await expect.poll(async () => (await probe.snapshot()).liveProjectContexts).toBe(0);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('test-set-save-data', { detail: false })));
    await waitForSettled3D(page, 'reactivities', 200);
    expect((await probe.snapshot()).liveProjectContexts).toBe(1);

    await probe.assertZeroErrors();
  } finally {
    await probe.cleanup();
  }
});

test('background tab, pagehide, and Next navigation unmount release all 3 scenes to 0 contexts', async ({
  page,
}) => {
  await emulateCapableDesktopHardware(page);
  await page.addInitScript(() => {
    let hidden = false;
    Object.defineProperty(document, 'hidden', { get: () => hidden, configurable: true });
    window.addEventListener('test-set-hidden', (ev) => {
      hidden = Boolean((ev as CustomEvent).detail);
      document.dispatchEvent(new Event('visibilitychange'));
    });
  });

  const probe = await installRetentionProbe(page);
  try {
    await page.goto('/', { waitUntil: 'networkidle' });

    async function warmAllThree() {
      for (const slug of PROJECT_3D_SLUGS) {
        await waitForSettled3D(page, slug, 200);
      }
      expect((await probe.snapshot()).liveProjectContexts).toBe(3);
    }

    // 1. Background tab (visibilitychange) -> 0 contexts; returning only initializes visible card.
    await warmAllThree();
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('test-set-hidden', { detail: true })));
    await expect.poll(async () => (await probe.snapshot()).liveProjectContexts).toBe(0);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('test-set-hidden', { detail: false })));
    await waitForSettled3D(page, 'reactivities', 200);
    expect((await probe.snapshot()).liveProjectContexts).toBe(1);

    // 2. pagehide -> 0 contexts; pageshow only initializes visible card.
    await warmAllThree();
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
    await expect.poll(async () => (await probe.snapshot()).liveProjectContexts).toBe(0);
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await waitForSettled3D(page, 'reactivities', 200);
    expect((await probe.snapshot()).liveProjectContexts).toBe(1);

    // 3. Client navigation to /uses unmounts all 3 cards -> 0 contexts, no late canvas recreation; returning to / top stays 0.
    await warmAllThree();
    await page.locator('aside nav a[href="/uses"]').click();
    await page.waitForURL('**/uses', { waitUntil: 'networkidle' });
    await expect.poll(async () => (await probe.snapshot()).liveProjectContexts).toBe(0);
    await page.waitForTimeout(300);
    expect((await probe.snapshot()).liveProjectContexts).toBe(0);
    await page.locator('aside a[href="/"]').first().click();
    await page.waitForURL(/\/$/);
    await page.waitForTimeout(300);
    expect((await probe.snapshot()).liveProjectContexts).toBe(0);

    await probe.assertZeroErrors();
  } finally {
    await probe.cleanup();
  }
});

test('real Chromium BFCache releases all 3 desktop scenes on leave, restores same document without duplicate observers, and restores only eligible cards', async ({
  baseURL,
}) => {
  const browser = await chromium.launch({
    channel: 'chromium',
    ignoreDefaultArgs: ['--disable-back-forward-cache'],
  });
  try {
    const page = await browser.newPage({
      baseURL,
      viewport: { width: 1366, height: 840 },
      deviceScaleFactor: 1,
      reducedMotion: 'no-preference',
      colorScheme: 'light',
    });
    await emulateCapableDesktopHardware(page);
    await page.addInitScript(() => {
      const id = crypto.randomUUID();
      window.addEventListener('pageshow', (event) => {
        if (!event.isTrusted) return;
        document.documentElement.dataset.documentId = id;
        document.documentElement.dataset.restored = String(event.persisted);
      });
    });
    const probe = await installRetentionProbe(page);

    await page.goto('/', { waitUntil: 'networkidle' });
    for (const slug of PROJECT_3D_SLUGS) {
      await waitForSettled3D(page, slug, 400);
    }
    expect((await probe.snapshot()).liveProjectContexts).toBe(3);
    const root = page.locator('html');
    await expect(root).toHaveAttribute('data-restored', 'false');
    const docId = await root.getAttribute('data-document-id');
    expect(docId).toBeTruthy();

    await page.evaluate(() => location.assign('/uses'));
    await page.waitForURL('**/uses', { waitUntil: 'networkidle' });
    await page.evaluate(() => history.back());
    await expect(page).toHaveURL('/');
    await expect(root).toHaveAttribute('data-restored', 'true');
    await expect(root).toHaveAttribute('data-document-id', docId!);

    // Only Reactivities (currently scrolled in view) restores; offscreen GraphRAG & Glasses are NOT recreated across navigation.
    await waitForSettled3D(page, 'reactivities', 400);
    const afterBack = await probe.snapshot();
    expect(afterBack.liveProjectContexts).toBe(1);
    expect(afterBack.projectCanvasesInDom).toBe(1);

    // Scrolling back to GraphRAG & Glasses rebuilds cleanly to 3 live scenes without duplicate canvases.
    await waitForSettled3D(page, 'glasses-ecommerce', 400);
    await waitForSettled3D(page, 'hybrid-graphrag-agent-platform', 400);
    const restoredAll = await probe.snapshot();
    expect(restoredAll.liveProjectContexts).toBe(3);
    expect(restoredAll.projectCanvasesInDom).toBe(3);

    await probe.assertZeroErrors();
    await probe.cleanup();
  } finally {
    await browser.close();
  }
});
