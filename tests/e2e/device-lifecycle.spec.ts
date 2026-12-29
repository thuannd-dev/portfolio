import { expect, test } from '@playwright/test';
import { deviceRequests, model, preview, watchDevice } from './helpers/project-preview';

test.use({ viewport: { width: 1366, height: 840 }, reducedMotion: 'no-preference' });

test('device-only chunks stay cold across routes, reduced motion and the top of Home', async ({ page }) => {
  const { chunks, requested } = deviceRequests(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const path of ['/projects', '/projects/hybrid-graphrag-agent-platform', '/articles', '/contact', '/missing-preview', '/']) {
    await page.goto(path, { waitUntil: 'networkidle' });
    expect([...requested], path).toEqual([]);
  }
  const card = preview(page);
  await card.center();
  await card.poster();
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('#intro canvas')).toHaveCount(1);
  expect([...requested]).toEqual([]);
  await card.center();
  await card.ready();
  for (const file of chunks) expect(requested.has('/_next/' + file)).toBe(true);
});

test('near preloads without drawing, then the visible device stops drawing at rest', async ({ page }) => {
  const probe = await watchDevice(page);
  const { stage, center, ready } = preview(page);
  await page.goto('/', { waitUntil: 'networkidle' });
  const request = page.waitForResponse(model);
  await stage.evaluate(el => scrollBy({ top: el.getBoundingClientRect().top - innerHeight - 100, behavior: 'instant' }));
  expect((await request).ok()).toBe(true);
  await expect(stage.locator('canvas')).toHaveCount(1);
  await expect(stage).toHaveAttribute('data-preview-state', 'loading');
  expect((await probe()).frames).toBe(0);
  await center();
  await ready();
  await expect.poll(async () => (await probe()).frames).toBeGreaterThan(1);
  await page.waitForTimeout(1500);
  const resting = await probe();
  await page.waitForTimeout(2000);
  expect(await probe()).toEqual(resting);
  await stage.hover({ position: { x: 30, y: 40 } });
  await expect.poll(async () => (await probe()).frames).toBeGreaterThan(resting.frames);
  await page.emulateMedia({ colorScheme: 'dark' });
  expect((await probe()).total).toBe(1);
});

test('pagehide disposes the context and persisted pageshow restores one scene from cached bytes', async ({ page }) => {
  const probe = await watchDevice(page);
  const card = preview(page);
  let loads = 0;
  page.on('request', r => { if (r.url().endsWith('.glb')) loads++; });
  await page.goto('/#projects', { waitUntil: 'networkidle' });
  await card.ready();
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await card.poster();
  expect((await probe()).alive).toBe(0);
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await card.ready();
  expect(await probe()).toMatchObject({ alive: 1, total: 2 });
  expect(loads).toBe(1);
});

test('live data saver, forced colors and reduced motion release a single renderer and reuse bytes', async ({ page }) => {
  const probe = await watchDevice(page);
  await page.addInitScript(() => {
    const connection = Object.assign(new EventTarget(), { saveData: false });
    Object.defineProperty(navigator, 'connection', { value: connection });
    window.addEventListener('toggle-saver', () => {
      connection.saveData = !connection.saveData;
      connection.dispatchEvent(new Event('change'));
    });
  });
  const card = preview(page);
  let loads = 0;
  page.on('request', r => { if (r.url().endsWith('.glb')) loads++; });
  await page.goto('/', { waitUntil: 'networkidle' });
  await card.center();
  await card.ready();
  const toggle = () => page.evaluate(() => dispatchEvent(new Event('toggle-saver')));
  await toggle();
  await card.poster();
  await toggle();
  await card.ready();
  await page.emulateMedia({ forcedColors: 'active' });
  await card.poster();
  await page.emulateMedia({ forcedColors: 'none' });
  await card.ready();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await card.poster();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await card.ready();
  expect(await probe()).toMatchObject({ alive: 1, total: 4 });
  expect(loads).toBe(1);
});

test('ten round trips keep one live context, one model download and a stable preview link', async ({ page }) => {
  const probe = await watchDevice(page);
  const card = preview(page);
  let loads = 0;
  page.on('request', r => { if (r.url().endsWith('.glb')) loads++; });
  await page.goto('/', { waitUntil: 'networkidle' });
  const geometry = () => card.stage.evaluate(el => [el.clientWidth, el.clientHeight, el.parentElement!.offsetTop]);
  const before = await geometry();
  await card.center();
  await card.ready();
  for (let i = 0; i < 10; i++) {
    await page.locator('#projects article').last().evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await card.poster();
    expect((await probe()).alive).toBe(0);
    await card.center();
    await card.ready();
    expect((await probe()).alive).toBe(1);
    expect(await geometry()).toEqual(before);
  }
  expect(loads).toBe(1);
});

test('late decode cannot replace a new generation or resurrect the preview after navigation', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const decode = HTMLImageElement.prototype.decode;
    let stalled = false;
    HTMLImageElement.prototype.decode = async function () {
      if (!stalled && this.closest('[data-preview-state]')) {
        stalled = true;
        await new Promise<void>(resolve => {
          window.addEventListener('resume-decode', () => resolve(), { once: true });
          document.documentElement.dataset.waiting = 'true';
        });
      }
      return decode.call(this);
    };
  });
  const card = preview(page);
  await page.goto('/', { waitUntil: 'networkidle' });
  await card.center();
  await expect(page.locator('html')).toHaveAttribute('data-waiting', 'true');
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await card.poster();
  await card.center();
  await card.ready();
  await card.stage.click();
  await expect(page).toHaveURL(/\/projects\/hybrid-graphrag-agent-platform$/);
  await page.evaluate(() => dispatchEvent(new Event('resume-decode')));
  await expect(card.stage).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a coarse pointer uses a smaller buffer and leaves native touch gestures intact', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 3 });
  try {
    const card = preview(page);
    await page.goto('/', { waitUntil: 'networkidle' });
    await card.center();
    await card.ready();
    const ratio = await card.stage.locator('canvas').evaluate((el: HTMLCanvasElement) => el.width / el.clientWidth);
    expect(ratio).toBeGreaterThan(1.24);
    expect(ratio).toBeLessThanOrEqual(1.25);
    await expect(card.stage).toHaveCSS('touch-action', 'auto');
    await card.stage.tap();
    await expect(page).toHaveURL(/\/projects\/hybrid-graphrag-agent-platform$/);
  } finally {
    await page.close();
  }
});

test('a missing Screen keeps the fallback for this mount even across eligibility changes', async ({ page }) => {
  let loads = 0;
  await page.route(model, async route => {
    loads++;
    const response = await route.fetch();
    const bytes = await response.body();
    const json = bytes.subarray(20, 20 + bytes.readUInt32LE(12));
    // Both the material and the node are called Screen. Rename both
    // without changing the length or offsets of the binary chunk.
    const fixture = json.toString().replaceAll('"Screen"', '"Absent"');
    expect(JSON.parse(fixture).nodes).toContainEqual(expect.objectContaining({ name: 'Absent' }));
    json.write(fixture);
    await route.fulfill({ response, body: bytes });
  });
  const { stage, center } = preview(page);
  await page.goto('/', { waitUntil: 'networkidle' });
  await center();
  await expect(stage).toHaveAttribute('data-preview-state', 'failed');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(stage).toHaveAttribute('data-preview-state', 'poster');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(stage).toHaveAttribute('data-preview-state', 'failed');
  await expect(stage.locator('canvas')).toHaveCount(0);
  await expect(stage.locator('img')).toBeVisible();
  expect(loads).toBe(1);
});
