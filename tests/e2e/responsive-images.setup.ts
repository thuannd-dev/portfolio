import { expect, test } from '@playwright/test';

// Rapid resize/navigation can cancel the first cold /_next/image request.
// Subsequent requests for the same variant can then stall on the same server.
// Decode the real candidates before any tests start cancelling navigations.
for (const route of ['/', '/projects/hybrid-graphrag-agent-platform']) {
  test(`responsive images decode before viewport changes: ${route}`, async ({ page }) => {
    // A cold run encodes multiple AVIF widths per asset, serially.
    test.slow();
    await page.goto(route);
    const candidates = await page.locator('main img[srcset]').evaluateAll((images) => {
      const sources = images.flatMap((image) =>
        (image as HTMLImageElement).srcset.split(',').map((item) => item.trim().split(/\s+/)[0])
      );
      return [...new Set(sources)].filter((src) => {
        const url = new URL(src, location.href);
        return url.pathname === '/_next/image' && Number(url.searchParams.get('w')) <= 1920;
      });
    });
    expect(candidates.length).toBeGreaterThan(0);
    if (route === '/') {
      expect(candidates.some((url) => url.includes('glasses-ecommerce-preview.png'))).toBe(true);
    }

    for (const src of candidates) {
      await test.step(decodeURIComponent(src), async () => {
        const width = await page.evaluate(async (url) => {
          const image = new Image();
          image.src = url;
          await image.decode();
          return image.naturalWidth;
        }, src);
        expect(width).toBeGreaterThan(0);
      });
    }
  });
}
