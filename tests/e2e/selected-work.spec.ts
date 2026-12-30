import { expect, test, type Locator, type Page } from '@playwright/test';
import { deviceRequests, preview, watchDevice } from './helpers/project-preview';
import { measureGlassesScreens, measureReactivitiesScreen } from './helpers/device-screen-projection';

test.use({ viewport: { width: 1366, height: 840 }, reducedMotion: 'no-preference', colorScheme: 'light' });
const phoneModel = '**/models/portfolio/iphone-11.glb';
const glasses = 'glasses-ecommerce';
const phone = (page: Page) => preview(page, glasses);

async function expectGlassesScreens(canvas: Locator) {
  await expect
    .poll(() => measureGlassesScreens(canvas), { timeout: 10000 })
    .toEqual({ photo: true, tryOn: true, paper: true, choices: [true, true, true] });
}

test('one Glasses canvas displays both screens on desktop and 390px mobile, falling back only at 320px', async ({ page }) => {
  const { requested } = deviceRequests(page);
  const pair = phone(page);
  await page.goto('/', { waitUntil: 'networkidle' });
  expect([...requested]).toEqual([]);
  await pair.center();
  await pair.ready();
  const canvas = pair.stage.locator('canvas');
  await expect(canvas).toHaveCount(1);
  await expect(canvas).toHaveCSS('pointer-events', 'none');
  await expect(canvas).toHaveAttribute('aria-hidden', 'true');
  for (const url of ['/models/portfolio/iphone-11.glb', '/images/devices/glasses-product.webp', '/images/devices/glasses-lenses.webp']) {
    expect(requested.has(url), url).toBe(true);
  }
  await expectGlassesScreens(canvas);

  // Phase 8 portrait 4:5 mobile stage keeps real 3D dual iPhones at 390px.
  await page.setViewportSize({ width: 390, height: 844 });
  await pair.center();
  await pair.ready();
  await expect(canvas).toHaveCount(1);
  await expectGlassesScreens(canvas);

  // Ultra-narrow 320px falls back cleanly to static poster and restores 3D on desktop.
  await page.setViewportSize({ width: 320, height: 568 });
  await pair.center();
  await pair.poster();
  await page.setViewportSize({ width: 1366, height: 840 });
  await pair.center();
  await pair.ready();
  await expect(canvas).toHaveCount(1);
});

for (const failure of ['second screen', 'bad phone'] as const) {
  test('Glasses falls back as one link on ' + failure, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', err => errors.push(err.message));
    if (failure === 'second screen') {
      await page.route('**/images/devices/glasses-lenses.webp', route => route.fulfill({ status: 404 }));
    } else {
      await page.route(phoneModel, route => route.fulfill({ body: 'broken' }));
    }
    const pair = phone(page);
    await page.goto('/', { waitUntil: 'networkidle' });
    await pair.center();
    await expect(pair.stage).toHaveAttribute('data-preview-state', 'failed');
    await expect(pair.stage.locator('canvas')).toHaveCount(0);
    await expect(pair.stage.locator('img')).toBeVisible();
    const link = pair.stage.locator('xpath=ancestor::a');
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAccessibleName(/Read .*Glasses.*case study/i);
    await link.press('Enter');
    await expect(page).toHaveURL(/\/projects\/glasses-ecommerce$/);
    expect(errors).toEqual([]);
  });
}

test('the phone entrance cannot intercept a pointer click on the case study', async ({ page }) => {
  const pair = phone(page);
  await page.goto('/', { waitUntil: 'networkidle' });
  await pair.center();
  await pair.ready();
  await pair.stage.click();
  await expect(page).toHaveURL(/\/projects\/glasses-ecommerce$/);
});

test('an ultra-narrow 320px phone preview stays static and requests neither mobile image nor phone model', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const { requested } = deviceRequests(page);
  const pair = phone(page);
  await page.goto('/', { waitUntil: 'networkidle' });
  await pair.center();
  await pair.poster();
  await expect(pair.stage.locator('img')).toHaveAttribute('srcset', /glasses-ecommerce-preview/);
  expect([...requested].filter(x => x.includes('iphone') || x.includes('/images/devices/'))).toEqual([]);
});

test('both laptop previews use one validated model and preserve their own screens across theme and scroll', async ({ page }) => {
  const graph = preview(page);
  const feed = preview(page, 'reactivities');
  const probe = await watchDevice(page, '#projects');
  const downloads: string[] = [];
  page.on('request', req => { if (req.url().endsWith('.glb')) downloads.push(new URL(req.url()).pathname); });
  await page.goto('/', { waitUntil: 'networkidle' });
  await graph.center();
  await graph.ready();
  await feed.center();
  await feed.ready();
  await graph.poster();
  await page.emulateMedia({ colorScheme: 'dark' });
  const feedPixels = () => measureReactivitiesScreen(feed.stage.locator('canvas'));
  await expect.poll(feedPixels, { timeout: 10000 }).toEqual({ banner: true, feed: true, calendar: true });
  await graph.center();
  await graph.ready();
  await feed.poster();
  await feed.center();
  await feed.ready();
  await expect.poll(feedPixels).toEqual({ banner: true, feed: true, calendar: true });
  expect(downloads.filter(p => p.endsWith('macbook-pro.glb'))).toHaveLength(1);
  expect((await probe()).alive).toBeLessThanOrEqual(2);
});

test('three nearby cards share at most two live contexts and release both on reduced motion', async ({ page }) => {
  const probe = await watchDevice(page, '#projects');
  await page.goto('/', { waitUntil: 'networkidle' });
  await preview(page).center();
  await preview(page).ready();
  await phone(page).stage.evaluate(el => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
  await phone(page).ready();
  await page.setViewportSize({ width: 1366, height: 1570 });
  await phone(page).center();
  await phone(page).ready();
  await expect.poll(async () => (await probe()).alive).toBe(2);
  await expect(page.locator('#projects canvas')).toHaveCount(2);
  await preview(page, 'reactivities').center();
  await page.setViewportSize({ width: 1366, height: 840 });
  await preview(page, 'reactivities').center();
  await preview(page, 'reactivities').ready();
  expect((await probe()).alive).toBeLessThanOrEqual(2);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('#projects canvas')).toHaveCount(0);
  expect((await probe()).alive).toBe(0);
});

test('Study-Hub keeps the entire grading illustration without WebGL or motion on reduced and forced colors', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { requested } = deviceRequests(page);
  await page.goto('/', { waitUntil: 'networkidle' });
  for (const width of [320, 390, 1366]) {
    await page.setViewportSize({ width, height: 840 });
    for (const slug of ['hybrid-graphrag-agent-platform', glasses, 'reactivities']) {
      const card = preview(page, slug);
      await card.center();
      await card.poster();
    }
    const score = page.locator('#projects [data-device="scorecard"]');
    await score.scrollIntoViewIfNeeded();
    await expect(score.locator('canvas')).toHaveCount(0);
    await expect(score.locator('svg[aria-hidden="true"], [aria-hidden="true"] svg')).toHaveCount(1);
    const img = score.locator('img');
    await img.evaluate((i: HTMLImageElement) => i.decode());
    await expect(img).toHaveCSS('object-fit', 'contain');
    await expect(img).toHaveAttribute('srcset', /studyhub-grading\.png/);
    await score.hover();
    await expect(score.locator(':scope > div').nth(1)).toHaveCSS('transform', 'none');
    const link = score.locator('xpath=ancestor::a');
    await expect(link).toHaveAttribute('href', '/projects/study-hub');
    await expect(link).toHaveAccessibleName(/Exam Grading Example/);
  }
  expect([...requested]).toEqual([]);
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'no-preference' });
  await expect(page.locator('#projects [data-device="scorecard"] > div').nth(1)).toHaveCSS('transform', 'none');
  await expect(page.locator('#projects canvas')).toHaveCount(0);
});
