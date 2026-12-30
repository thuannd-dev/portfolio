import { expect, test, type Locator } from '@playwright/test';
import { measureGraphRagScreen } from './helpers/device-screen-projection';

test.use({ viewport: { width: 1366, height: 840 }, reducedMotion: 'no-preference', colorScheme: 'dark' });

// Check the composited pixels inside the projected MacBook Screen bounds,
// normalized to projected screen area (blue New Chat & Send controls + bright canvas).
async function expectChat(canvas: Locator) {
  await expect
    .poll(() => measureGraphRagScreen(canvas), { timeout: 10000 })
    .toEqual({ bright: true, menu: true, send: true });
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
  await expectChat(canvas);
  expect(await size()).toEqual(before);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 390, height: 844 });
  await link.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expectChat(canvas);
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
