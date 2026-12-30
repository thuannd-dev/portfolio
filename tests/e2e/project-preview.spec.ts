import { expect, test, type Page } from '@playwright/test';

const model = '**/models/portfolio/macbook-pro.glb';
const slug = 'hybrid-graphrag-agent-platform';
test.use({ viewport: { width: 1366, height: 840 }, reducedMotion: 'no-preference' });

async function visit(page: Page) {
  await page.goto('/', { waitUntil: 'networkidle' });
  const link = page.locator('#projects article[data-project-slug="' + slug + '"] a').first();
  await link.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(link).toHaveAccessibleName(/Read .*case study .*Sanitized Knowledge Chat UI/);
  await expect(link).toHaveAttribute('href', '/projects/' + slug);
  const image = link.locator('img');
  await image.evaluate((im: HTMLImageElement) => im.decode());
  await expect(image).toHaveAttribute('srcset', /graphrag-chat-preview/);
  return { link, stage: link.locator('[data-preview-state]'), image };
}

async function expectPoster(page: Page, state: 'poster' | 'failed') {
  const { stage, image, link } = await visit(page);
  await expect(stage).toHaveAttribute('data-preview-state', state);
  await expect(link.locator('canvas')).toHaveCount(0);
  await expect(image).toBeVisible();
  expect(await image.evaluate((im: HTMLImageElement) => {
    for (let el: HTMLElement | null = im; el; el = el.parentElement) {
      if (getComputedStyle(el).opacity === '0') return false;
    }
    return im.naturalWidth > 0;
  })).toBe(true);
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp('/projects/' + slug + '$'));
  await expect(page.locator('[data-preview-state]')).toHaveCount(0);
}

test.describe('GraphRAG static preview', () => {
  test.describe('server HTML', () => {
    test.use({ javaScriptEnabled: false });
    test('image and case study work without JavaScript', async ({ page }) => {
      await expectPoster(page, 'poster');
    });
  });

  for (const setting of ['reduce', 'forced colors', 'save data', 'narrow'] as const) {
    test(setting + ' keeps the original link and never downloads a device', async ({ page }) => {
      const models: string[] = [];
      page.on('request', req => { if (req.url().endsWith('.glb')) models.push(req.url()); });
      if (setting === 'reduce') await page.emulateMedia({ reducedMotion: 'reduce' });
      if (setting === 'forced colors') await page.emulateMedia({ forcedColors: 'active' });
      if (setting === 'narrow') await page.setViewportSize({ width: 320, height: 700 });
      if (setting === 'save data') await page.addInitScript(() => {
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
      });
      await expectPoster(page, 'poster');
      expect(models).toEqual([]);
    });
  }

  for (const failure of ['blocked', 'invalid', 'no WebGL'] as const) {
    test(failure + ' restores the original preview and keyboard navigation', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      if (failure === 'blocked') await page.route(model, route => route.abort());
      if (failure === 'invalid') await page.route(model, route => route.fulfill({ body: 'bad model' }));
      if (failure === 'no WebGL') await page.addInitScript(() => {
        const getContext = HTMLCanvasElement.prototype.getContext;
        Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
          value(this: HTMLCanvasElement, ...args: unknown[]) {
            if (args[0] === 'webgl2' && this.closest('[data-preview-state]')) return null;
            return Reflect.apply(getContext, this, args);
          },
        });
      });
      await expectPoster(page, 'failed');
      expect(errors).toEqual([]);
    });
  }

  test('changing motion while loading cancels the pending model', async ({ page }) => {
    let resume!: () => void;
    const delay = new Promise<void>(resolve => { resume = resolve; });
    await page.route(model, async route => {
      await delay;
      await route.continue();
    });
    const pending = page.waitForRequest(model);
    const { stage } = await visit(page);
    await pending;
    await expect(stage).toHaveAttribute('data-preview-state', 'loading');
    await expect(stage.locator('img')).toBeVisible();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(stage).toHaveAttribute('data-preview-state', 'poster');
    resume();
    await page.waitForLoadState('networkidle');
    await expect(stage.locator('canvas')).toHaveCount(0);
    await expect(stage).toHaveAttribute('data-preview-state', 'poster');
    expect(await stage.locator('img').evaluate((im: HTMLImageElement) => {
      for (let el: HTMLElement | null = im; el; el = el.parentElement) {
        if (getComputedStyle(el).opacity === '0') return false;
      }
      return true;
    })).toBe(true);
  });
});
