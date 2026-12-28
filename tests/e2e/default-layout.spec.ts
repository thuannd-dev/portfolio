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

// At 1366px, Phase 5B aligned the Glasses CTA row from 2 rows to 1 (-50px above #skills/#about).
// The regions below keep identical dimensions/layout, but shifting their document Y by -50px
// shifts curved pill-border RGB AA by <=5/255 (92 raw RGB pixels on skills-1366, 4 on about-1366;
// Playwright's AA-aware matcher flags <=19 non-AA pixels at threshold 0).
// Guard both bounds: 0 pixels may exceed threshold 0.025 AND <=25 non-AA pixels at threshold 0.
const SKIA_LAYER_SHIFT_1366_SNAPSHOTS = new Set(['skills-1366', 'about-1366']);

async function compareRegion(locator: Locator, name: string) {
  await locator.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const isShifted1366 = SKIA_LAYER_SHIFT_1366_SNAPSHOTS.has(name);
  await expect(locator).toHaveScreenshot(name + '.png', {
    animations: 'disabled',
    scale: 'css',
    maxDiffPixels: 0,
    threshold: isShifted1366 ? 0.025 : 0,
  });
  if (isShifted1366) {
    await expect(locator).toHaveScreenshot(name + '.png', {
      animations: 'disabled',
      scale: 'css',
      maxDiffPixels: 25,
      threshold: 0,
    });
  }
}

test.use({ reducedMotion: 'reduce', colorScheme: 'dark', deviceScaleFactor: 1 });

const isWin32 = process.platform === 'win32';

test('local fonts render Latin and Vietnamese at every portfolio weight', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const external: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'font' && new URL(request.url()).origin !== origin) {
      external.push(request.url());
    }
  });
  await page.goto('/contact');
  const missing = await page.evaluate(async () => {
    const families = {
      'Space Grotesk': [500, 600, 700],
      Inter: [400, 500, 600],
      'JetBrains Mono': [400, 500, 700],
    };
    const failures: string[] = [];
    for (const [family, weights] of Object.entries(families)) {
      for (const weight of weights) {
        const font = `${weight} 16px "${family}"`;
        for (const sample of ['A', 'Ậ']) {
          const faces = await document.fonts.load(font, sample);
          if (!faces.some((face) => face.status === 'loaded')) failures.push(font + ' ' + sample);
        }
      }
    }
    return failures;
  });
  expect(missing).toEqual([]);
  expect(external).toEqual([]);
});

function centerY(rect: { y: number; height: number }) {
  return rect.y + rect.height / 2;
}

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

    const firstIndexBox = await bounds(indices.first());
    const firstSkillHeadingBox = await bounds(page.locator('#skills h3').first());
    expect
      .soft(firstSkillHeadingBox.x, 'Skill heading clears index at ' + width)
      .toBeGreaterThan(firstIndexBox.x + firstIndexBox.width);
    if (isWin32) {
      expect.soft(Math.abs(firstSkillHeadingBox.x - skillX)).toBeLessThan(1);
    }

    const socialY = await page
      .locator('footer [aria-label="Social profiles"] a')
      .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().y));
    expect(socialY).toHaveLength(3);
    expect.soft(new Set(socialY).size, 'Social row at ' + width).toBe(1);

    const emailBtn = page.locator('#about button').filter({ hasText: '@' });
    const email = await bounds(emailBtn);
    const aboutCtaRow = await bounds(emailBtn.locator('xpath=..'));
    expect
      .soft(email.x + email.width, 'About email stays inside row at ' + width)
      .toBeLessThanOrEqual(aboutCtaRow.x + aboutCtaRow.width + 1);
    // Align centerY only across CTA controls that share the same visual row (valid flex-wrap allowed)
    const rowControls = await emailBtn
      .locator('xpath=../*')
      .evaluateAll((nodes) =>
        nodes.map((node) => {
          const r = node.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height };
        })
      );
    for (let i = 0; i < rowControls.length; i += 1) {
      const ctrl = rowControls[i];
      expect
        .soft(ctrl.x, `About CTA[${i}] stays inside left edge at ${width}`)
        .toBeGreaterThanOrEqual(aboutCtaRow.x - 1);
      expect
        .soft(ctrl.x + ctrl.width, `About CTA[${i}] fits right edge at ${width}`)
        .toBeLessThanOrEqual(aboutCtaRow.x + aboutCtaRow.width + 1);
      for (let j = i + 1; j < rowControls.length; j += 1) {
        const other = rowControls[j];
        const overlapX =
          Math.min(ctrl.x + ctrl.width, other.x + other.width) - Math.max(ctrl.x, other.x);
        const overlapY =
          Math.min(ctrl.y + ctrl.height, other.y + other.height) - Math.max(ctrl.y, other.y);
        expect
          .soft(
            overlapX <= 1 || overlapY <= 1,
            `About CTA[${i}] and CTA[${j}] must not overlap at ${width}`
          )
          .toBe(true);
        const sameRow = Math.abs(ctrl.y - other.y) < Math.min(ctrl.height, other.height) / 2;
        if (sameRow) {
          expect
            .soft(
              Math.abs(centerY(ctrl) - centerY(other)),
              `About same-row CTA alignment at ${width}`
            )
            .toBeLessThan(1);
        }
      }
    }
    if (isWin32) {
      expect.soft(Math.abs(email.x - expectedX), 'About email at ' + width).toBeLessThan(1);
    }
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
    const formBox = await bounds(page.locator('main form'));
    expect
      .soft(submit.x, 'Submit stays inside left edge of form at ' + width)
      .toBeGreaterThanOrEqual(formBox.x - 1);
    expect
      .soft(submit.x + submit.width, 'Submit fits form at ' + width)
      .toBeLessThanOrEqual(formBox.x + formBox.width + 1);
    if (isWin32) {
      expect.soft(Math.abs(submit.width - 163.61), 'Submit at ' + width).toBeLessThan(1);
    }
    const emailLink = page.locator('main a.select-all');
    const lines = await emailLink.evaluate(
      (el) => new Set([...el.getClientRects()].map((r) => r.top)).size
    );
    expect.soft(lines, 'Email lines at ' + width).toBe(1);
    const emailBox = await bounds(emailLink);
    const directCard = await bounds(emailLink.locator('xpath=../../..'));
    expect
      .soft(emailBox.x, 'Direct email stays inside left edge of card at ' + width)
      .toBeGreaterThanOrEqual(directCard.x - 1);
    expect
      .soft(emailBox.x + emailBox.width, 'Direct email fits card at ' + width)
      .toBeLessThanOrEqual(directCard.x + directCard.width + 1);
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
