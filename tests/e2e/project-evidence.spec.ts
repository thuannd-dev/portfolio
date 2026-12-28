import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'reduce' });

test('GraphRAG question and review steps fit narrow screens outside the scrolling graph', async ({
  page,
}) => {
  await page.goto('/projects/hybrid-graphrag-agent-platform', { waitUntil: 'networkidle' });
  const heading = page.locator('h3[id*="traceability-walkthrough"]');
  const question = page.locator('blockquote').filter({ hasText: 'HOLD' });
  const results = page.locator('ol').filter({ hasText: 'SCR-ORD-009' });
  await expect(question).toBeVisible();
  await expect(results).toContainText(/unverified/i);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const region of [heading, question, results]) {
      const fits = await region.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth && el.scrollWidth <= el.clientWidth + 1;
      });
      expect(fits, region + ' at ' + width).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width
    );
  }
});

test('Study-Hub cards and hero load the shared illustration in the existing 16:9 frame', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/projects/study-hub', { waitUntil: 'networkidle' });
  const path = new URL((await page.locator('meta[property="og:image"]').getAttribute('content'))!)
    .pathname;
  const alt = await page.locator('meta[property="og:image:alt"]').getAttribute('content');
  for (const route of ['/projects/study-hub', '/projects', '/']) {
    if (route !== '/projects/study-hub') await page.goto(route, { waitUntil: 'networkidle' });
    const img = page.getByRole('img', { name: /Study-Hub.*grading/i });
    await img.scrollIntoViewIfNeeded();
    await expect(img).toHaveAttribute('alt', alt!);
    const image = await img.evaluate(async (el: HTMLImageElement) => {
      await el.decode();
      const url = new URL(el.currentSrc);
      return {
        path: url.searchParams.get('url') ?? url.pathname,
        ratio: el.clientWidth / el.clientHeight,
      };
    });
    expect(image.path).toBe(path);
    expect(image.ratio).toBeCloseTo(16 / 9, 1);
  }
});
