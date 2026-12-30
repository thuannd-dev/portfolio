import { expect, test, type Locator, type Page } from '@playwright/test';

test.use({ viewport: { width: 1366, height: 840 }, reducedMotion: 'no-preference', colorScheme: 'dark' });

// Check the composited pixels, including the blue controls at opposite corners.
// A blank, black, inverted or missing WebGL texture must not pass as "ready".
async function expectChat(page: Page, canvas: Locator) {
  await expect.poll(async () => {
    const png = await canvas.screenshot({ animations: 'disabled' });
    return page.evaluate(async data => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const c = document.createElement('canvas');
      const w = c.width = image.width;
      const h = c.height = image.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const px = ctx.getImageData(0, 0, w, h).data;
      let light = 0, newChat = 0, send = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const r = px[i], g = px[i + 1], b = px[i + 2];
          if (x > w * .25 && x < w * .75 && y > h * .17 && y < h * .67 &&
              Math.min(r, g, b) > 205) light++;
          if (b - r < 70 || b < 110 || r > 100) continue;
          if (x > w * .21 && x < w * .33 && y > h * .17 && y < h * .24) newChat++;
          if (x > w * .69 && x < w * .76 && y > h * .62 && y < h * .71) send++;
        }
      }
      return { bright: light > w * h * .19, menu: newChat > w * h * .001, send: send > 6 };
    }, png.toString('base64'));
  }, { timeout: 10000 }).toEqual({ bright: true, menu: true, send: true });
}

test('only GraphRAG loads on approach and draws a legible, upright chat without shifting the link', async ({ page }) => {
  const models: string[] = [];
  const errors: string[] = [];
  page.on('request', req => { if (req.url().endsWith('.glb')) models.push(req.url()); });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => {
    if (/GL_INVALID|INVALID_VALUE|THREE.WebGLProgram/.test(msg.text())) errors.push(msg.text());
  });
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('#projects [data-preview-state]')).toHaveCount(3);
  const stage = page.locator('[data-project-slug="hybrid-graphrag-agent-platform"] [data-preview-state]');
  await expect(stage).toHaveCount(1);
  await expect(stage).toHaveAttribute('data-preview-state', 'poster');
  expect(models).toEqual([]);
  const link = page.locator('article[data-project-slug="hybrid-graphrag-agent-platform"] a').first();
  const size = () => link.evaluate((el: HTMLAnchorElement) => [el.clientWidth, el.clientHeight, el.offsetTop]);
  const before = await size();
  await link.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(stage).toHaveAttribute('data-preview-state', 'ready');
  const canvas = stage.locator('canvas');
  await expect(canvas).toHaveAttribute('aria-hidden', 'true');
  await expect(canvas).toHaveCSS('pointer-events', 'none');
  await expect(link.locator('a,button,[tabindex]')).toHaveCount(0);
  await expect(link).toHaveAccessibleName(/Sanitized Knowledge Chat UI/);
  await expectChat(page, canvas);
  expect(await size()).toEqual(before);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 390, height: 844 });
  await link.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expectChat(page, canvas);
  expect(models).toHaveLength(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(canvas).toHaveCount(0);
  await expect(stage).toHaveAttribute('data-preview-state', 'poster');
  await page.goto('/projects', { waitUntil: 'networkidle' });
  await expect(stage).toHaveCount(0);
  await expect(page.locator('[data-preview-state]')).toHaveCount(0);
  expect(models).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('losing the laptop WebGL context restores the original image and pointer link', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  const stage = page.locator('[data-project-slug="hybrid-graphrag-agent-platform"] [data-preview-state]');
  await stage.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(stage).toHaveAttribute('data-preview-state', 'ready');
  await stage.locator('canvas').evaluate((c: HTMLCanvasElement) => {
    c.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext();
  });
  await expect(stage).toHaveAttribute('data-preview-state', 'failed');
  await expect(stage.locator('canvas')).toHaveCount(0);
  await expect(stage.locator('img')).toBeVisible();
  await stage.click();
  await expect(page).toHaveURL(/\/projects\/hybrid-graphrag-agent-platform$/);
});
