import { expect, test, type Locator, type Page } from '@playwright/test';
import sharp from 'sharp';
import { deviceRequests, preview, watchDevice } from './helpers/project-preview';

test.use({ viewport: { width: 1366, height: 840 }, reducedMotion: 'no-preference', colorScheme: 'light' });
const phoneModel = '**/models/portfolio/iphone-11.glb';
const glasses = 'glasses-ecommerce';
const phone = (page: Page) => preview(page, glasses);

async function pixels(canvas: Locator) {
  const shot = await canvas.screenshot({ animations: 'disabled' });
  const { data, info } = await sharp(shot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return (x: number, y: number, w: number, h: number, match: (r: number, g: number, b: number) => boolean) => {
    let count = 0;
    for (let row = Math.floor(y * info.height); row < (y + h) * info.height; row++) {
      for (let col = Math.floor(x * info.width); col < (x + w) * info.width; col++) {
        const i = (row * info.width + col) * info.channels;
        if (match(data[i], data[i + 1], data[i + 2])) count++;
      }
    }
    return count;
  };
}

test('one Glasses canvas displays the product on the left and three lens choices on the right', async ({ page }) => {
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
  const dark = (r: number, g: number, b: number) => Math.max(r, g, b) < 80;
  const white = (r: number, g: number, b: number) => Math.min(r, g, b) > 210;
  await expect.poll(async () => {
    const count = await pixels(canvas);
    return {
      photo: count(.30, .32, .09, .095, (r, g, b) => r < 150 && g > r + 5 && b > r + 3) > 60,
      tryOn: count(.329, .50, .07, .055, dark) > 75,
      paper: count(.615, .32, .08, .55, white) > 4000,
      choices: [.645, .735, .82].map(y => count(.545, y, .058, .063, dark) > 35),
    };
  }, { timeout: 10000 }).toEqual({ photo: true, tryOn: true, paper: true, choices: [true, true, true] });
  await page.setViewportSize({ width: 390, height: 844 });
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

test('a narrow phone preview stays static and requests neither mobile image nor phone model', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { requested } = deviceRequests(page);
  const pair = phone(page);
  await page.goto('/', { waitUntil: 'networkidle' });
  await pair.center();
  await pair.poster();
  await expect(pair.stage.locator('img')).toHaveAttribute('srcset', /glasses-ecommerce-preview/);
  await preview(page, 'reactivities').center();
  await preview(page, 'reactivities').ready();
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
  const feedPixels = async () => {
    const count = await pixels(feed.stage.locator('canvas'));
    return {
      banner: count(.25, .15, .50, .06, (r, g, b) => b > 95 && b > r + 60) > 1000,
      feed: count(.26, .25, .34, .37, (r, g, b) => Math.min(r, g, b) > 210) > 14000,
      calendar: count(.65, .48, .10, .19, (r, g, b) => r > 180 && g > 170 && b < 155) > 6,
    };
  };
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
    const img = score.locator('img');
    await img.evaluate((i: HTMLImageElement) => i.decode());
    await expect(img).toHaveCSS('object-fit', 'contain');
    await expect(img).toHaveAttribute('srcset', /studyhub-grading\.png/);
    await score.hover();
    await expect(score.locator(':scope > div')).toHaveCSS('transform', 'none');
    await expect(score.getByText('Exam Grading Example')).toBeVisible();
    await expect(score.locator('xpath=ancestor::a')).toHaveAttribute('href', '/projects/study-hub');
  }
  expect([...requested]).toEqual([]);
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'no-preference' });
  await expect(page.locator('#projects [data-device="scorecard"] > div')).toHaveCSS('transform', 'none');
  await expect(page.locator('#projects canvas')).toHaveCount(0);
});
