import { chromium, expect, test } from '@playwright/test';
import { deviceRequests, preview, watchDevice } from './helpers/project-preview';

const glasses = 'glasses-ecommerce';
const graph = 'hybrid-graphrag-agent-platform';
const options = {
  viewport: { width: 390, height: 844 },
  reducedMotion: 'no-preference',
  colorScheme: 'light',
} as const;

test.use(options);

for (const stall of ['model', 'scene import', 'phone decode', 'poster decode'] as const) {
  test(`preview deadline releases a stalled ${stall} and ignores late completion`, async ({ page }) => {
    const slug = stall === 'poster decode' ? graph : glasses;
    const card = preview(page, slug);
    const probe = await watchDevice(page, '[data-project-slug="' + slug + '"]');
    const errors: string[] = [];
    page.on('pageerror', err => errors.push(err.message));
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    let blocked = 0;
    const { chunks } = deviceRequests(page);
    if (stall === 'model' || stall === 'scene import') {
      await page.route(url => stall === 'model' ? url.pathname.endsWith('/iphone-11.glb') :
        chunks.some(file => url.pathname.endsWith('/' + file)), async route => {
        blocked++;
        await gate;
        await route.continue().catch(() => {});
      });
    } else {
      await page.addInitScript(phone => {
        const original = HTMLImageElement.prototype.decode;
        const gate = new Promise<void>(resolve =>
          window.addEventListener('resume-preview', () => resolve(), { once: true }));
        HTMLImageElement.prototype.decode = async function () {
          const matches = phone ? this.src.startsWith('blob:') :
            this.closest('[data-device="laptop"]') !== null;
          if (!matches) return original.call(this);
          await original.call(this);
          document.documentElement.dataset.decodeBlocked = 'true';
          await gate;
          document.documentElement.dataset.decodeReleased = 'true';
        };
      }, stall === 'phone decode');
    }

    try {
      await page.goto('/', { waitUntil: 'networkidle' });
      await card.center();
      await expect(card.stage).toHaveAttribute('data-preview-state', 'loading');
      if (stall === 'model' || stall === 'scene import') {
        await expect.poll(() => blocked).toBeGreaterThan(0);
      } else {
        await expect(page.locator('html')).toHaveAttribute('data-decode-blocked', 'true');
      }
      const loader = card.stage.locator(':scope > [class*="loader"]');
      await expect(loader).toHaveCSS('opacity', '1');
      await expect(card.stage).toHaveAttribute('data-preview-state', 'failed', { timeout: 14000 });
      await expect(loader).toHaveCSS('opacity', '0');
      await expect(card.stage.locator(':scope > div:has(img)')).toHaveCSS('opacity', '1');
      await expect(card.stage.locator('canvas')).toHaveCount(0);
      expect(await loader.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
    } finally {
      release();
      await page.evaluate(() => dispatchEvent(new Event('resume-preview')));
    }
    if (stall.endsWith('decode')) {
      await expect(page.locator('html')).toHaveAttribute('data-decode-released', 'true');
    }
    await page.waitForLoadState('networkidle');
    // A late resolution must not reacquire the slot on the next intersection.
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await expect(card.stage).not.toBeInViewport();
    await card.center();
    await expect(card.stage).toBeInViewport();
    await expect(card.stage).toHaveAttribute('data-preview-state', 'failed');
    await expect(card.stage.locator('canvas')).toHaveCount(0);
    expect((await probe()).total).toBe(0);
    expect(errors).toEqual([]);
  });
}

test('real Chromium BFCache restores the same document, layout and one Glasses canvas', async ({ baseURL }) => {
  // The default headless shell disables BFCache. Use the bundled full Chromium.
  const browser = await chromium.launch({
    channel: 'chromium',
    ignoreDefaultArgs: ['--disable-back-forward-cache'],
  });
  try {
    const page = await browser.newPage({ ...options, baseURL });
    await page.addInitScript(() => {
      const id = crypto.randomUUID();
      window.addEventListener('pageshow', event => {
        if (!event.isTrusted) return;
        document.documentElement.dataset.documentId = id;
        document.documentElement.dataset.restored = String(event.persisted);
      });
    });
    const card = preview(page, glasses);
    const geometry = () => card.stage.evaluate(el => {
      const stage = el.getBoundingClientRect();
      const canvas = el.querySelector('canvas')!.getBoundingClientRect();
      const details = el.closest('article')!.children[1].getBoundingClientRect();
      return [scrollY, stage.top, stage.height, canvas.width, canvas.height, details.top];
    });
    await page.goto('/', { waitUntil: 'networkidle' });
    await card.center();
    await card.ready();
    const root = page.locator('html');
    await expect(root).toHaveAttribute('data-restored', 'false');
    const id = await root.getAttribute('data-document-id');
    expect(id).toBeTruthy();
    const before = await geometry();
    await page.evaluate(() => location.assign('/uses'));
    await page.waitForURL('**/uses', { waitUntil: 'networkidle' });
    await page.evaluate(() => history.back());
    await expect(page).toHaveURL('/');
    await expect(root).toHaveAttribute('data-restored', 'true');
    await expect(root).toHaveAttribute('data-document-id', id!);
    await card.ready();
    await expect(card.stage.locator('canvas')).toHaveCount(1);
    expect(await geometry()).toEqual(before);
  } finally {
    await browser.close();
  }
});
