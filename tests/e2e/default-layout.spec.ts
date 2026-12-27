import { expect, test, type Locator, type Page } from '@playwright/test';

// Phase 2 (5ebcb8c), Chromium at 100% text and zoom. Geometry runs on
// every OS. Pixel snapshots are specific to the OS that rasterized them.
const viewports = [
  // width, height, name field width, email CTA x, first skill heading x
  [320, 568, 222, 45, 69.6],
  [375, 812, 277, 45, 69.6],
  [390, 844, 292, 45, 69.6],
  [768, 1024, 293, 282.2, 116],
  [1024, 600, 191.5, 702.55, 200],
  [1366, 768, 244, 854, 281],
  [1920, 1080, 244, 1131, 558],
];

async function openDefault(page: Page, route: string) {
  await page.goto(route, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect(page.locator('html')).toHaveCSS('font-size', '16px');
}

async function bounds(locator: Locator) {
  const rect = await locator.boundingBox();
  if (!rect) throw new Error('Missing layout target: ' + locator);
  return rect;
}

async function compareRegion(locator: Locator, name: string) {
  await locator.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(locator).toHaveScreenshot(name + '.png', {
    animations: 'disabled',
    scale: 'css',
    maxDiffPixels: 0,
    threshold: 0,
  });
}

test.use({ reducedMotion: 'reduce', colorScheme: 'dark', deviceScaleFactor: 1 });

test('Phase 2 default layout keeps numbering, email, buttons and social row intact', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
  await openDefault(page, '/');
  const indices = page.locator('#skills .group > div:first-of-type > span:first-child');
  await expect(indices.first()).toHaveText('01');
  for (const [width, height, , expectedX, skillX] of viewports) {
    await page.setViewportSize({ width, height });
    const text = await indices.evaluateAll((nodes) =>
      nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return { height: rect.height, lineHeight: parseFloat(getComputedStyle(node).lineHeight) };
      })
    );
    for (const item of text)
      expect.soft(item.height, 'Skill number at ' + width).toBe(item.lineHeight);
    expect
      .soft(Math.abs((await bounds(page.locator('#skills h3').first())).x - skillX))
      .toBeLessThan(1);
    const socialY = await page
      .locator('footer [aria-label="Social profiles"] a')
      .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().y));
    expect(socialY).toHaveLength(3);
    expect.soft(new Set(socialY).size, 'Social row at ' + width).toBe(1);
    const email = await bounds(page.locator('#about button').filter({ hasText: '@' }));
    expect.soft(Math.abs(email.x - expectedX), 'About email at ' + width).toBeLessThan(1);
  }
  await openDefault(page, '/contact');
  for (const [width, height, inputWidth] of viewports) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(
        async () => {
          const field = await bounds(page.locator('#contact-name'));
          return Math.abs(field.width - inputWidth);
        },
        { message: 'Name at ' + width }
      )
      .toBeLessThan(1);
    const submit = await bounds(page.locator('form [type=submit]'));
    expect.soft(Math.abs(submit.width - 163.61), 'Submit at ' + width).toBeLessThan(1);
    const lines = await page
      .locator('main a.select-all')
      .evaluate((el) => new Set([...el.getClientRects()].map((r) => r.top)).size);
    expect.soft(lines, 'Email lines at ' + width).toBe(1);
  }
});

test.describe('Phase 2 reference screenshots', () => {
  test.skip(
    process.platform !== 'win32',
    'Windows Chromium pixel references. Layout assertions run on all platforms.'
  );
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [1024, 600],
    [1366, 768],
  ]) {
    test('unchanged regions at ' + width + 'px', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
      await page.setViewportSize({ width, height });
      await openDefault(page, '/');
      await compareRegion(page.locator('#skills .group').first(), 'skills-' + width);
      await compareRegion(
        page.locator('#about button').filter({ hasText: '@' }).locator('xpath=..'),
        'about-' + width
      );
      await compareRegion(page.locator('footer [aria-label="Social profiles"]'), 'social-' + width);
      await openDefault(page, '/contact');
      await compareRegion(
        page.locator('main a.select-all').locator('xpath=../../..'),
        'direct-' + width
      );
      await page.locator('form [type=submit]').click();
      await compareRegion(page.locator('#contact-result [role=alert]'), 'alert-' + width);
    });
  }
});
