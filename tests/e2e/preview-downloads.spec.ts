import { expect, test } from '@playwright/test';
import { preview } from './helpers/project-preview';

test('fast transitions between projects fetch each validated device asset exactly once', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 840 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const requests: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (/^\/(models\/portfolio|images\/devices)\//.test(path)) requests.push(path);
  });
  await page.goto('/', { waitUntil: 'networkidle' });
  for (let pass = 0; pass < 2; pass++) {
    for (const slug of ['hybrid-graphrag-agent-platform', 'glasses-ecommerce', 'reactivities']) {
      const card = preview(page, slug);
      await card.center();
      await card.ready();
    }
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await expect(page.locator('#projects canvas')).toHaveCount(0);
  }
  expect(requests.sort()).toEqual([
    '/images/devices/glasses-lenses.webp',
    '/images/devices/glasses-product.webp',
    '/models/portfolio/iphone-11.glb',
    '/models/portfolio/macbook-pro.glb',
  ]);
});
