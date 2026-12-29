import { test, expect, type APIResponse } from '@playwright/test';
import { readFileSync } from 'node:fs';

function header(response: APIResponse, name: string) {
  const values = response.headersArray().filter(h => h.name.toLowerCase() === name);
  expect(values, response.url() + ' ' + name).toHaveLength(1);
  return values[0].value;
}

test('security headers cover sitemap, assets, errors and safe API responses', async ({ request }) => {
  const sitemap = await request.get('/sitemap.xml');
  const routes = [...(await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g)]
    .map(match => new URL(match[1]).pathname);
  expect(routes).toHaveLength(12);
  expect(new Set(routes).size).toBe(12);
  expect(routes.some(path => path.startsWith('/api/'))).toBe(false);
  const resources: [string, number, string][] = [
    ['/missing-6b', 404, 'text/html'], ['/robots.txt', 200, 'text/plain'],
    ['/sitemap.xml', 200, 'application/xml'], ['/icon.svg', 200, 'image/svg+xml'],
    ['/resume.pdf', 200, 'application/pdf'], ['/images/studyhub-grading.png', 200, 'image/png'],
    ['/api/contact', 405, ''], ['/api/csp-report', 405, ''],
  ];
  for (const path of routes) resources.push([path, 200, 'text/html']);
  for (const [path, status, mime] of resources) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(status);
    if (mime) expect(header(res, 'content-type').split(';')[0]).toBe(mime);
    expect(header(res, 'x-content-type-options')).toBe('nosniff');
    expect(header(res, 'x-frame-options')).toBe('DENY');
    expect(header(res, 'referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(header(res, 'permissions-policy').split(',').map(s => s.trim()).sort())
      .toEqual(['camera=()', 'geolocation=()', 'microphone=()']);
    if (mime === 'text/html') expect(res.headers()['content-security-policy']).toBeUndefined();
    if (mime === 'image/png') {
      expect(header(res, 'cache-control')).toBe('public, max-age=3600, stale-while-revalidate=86400');
    }
    if (mime === 'application/pdf') {
      expect(new URL(res.url()).pathname).toBe('/resume.pdf');
      expect(res.headers()['content-disposition']).toBeUndefined();
      expect((await res.body()).equals(readFileSync('public/resume.pdf'))).toBe(true);
    }
  }
});

test('favicon and inline diagrams work independently of the raster optimizer', async ({ page, request }) => {
  const icon = await request.get('/icon.svg');
  expect(await icon.text()).toContain('<svg');
  const optimized = await request.get('/_next/image', {
    params: { url: '/images/studyhub-grading.png', w: 640, q: 75 },
    headers: { Accept: 'image/webp' },
  });
  expect(optimized.status()).toBe(200);
  expect(header(optimized, 'content-type')).toBe('image/webp');
  expect(header(optimized, 'content-security-policy')).toContain('sandbox');
  await page.goto('/projects/study-hub');
  await expect(page.locator('link[rel="icon"][href^="/icon.svg"]')).toHaveCount(1);
  await expect(page.locator('figure [data-diagram-canvas] svg').first()).toBeVisible();
  const image = page.locator('img[src*="studyhub-grading"]').first();
  await image.scrollIntoViewIfNeeded();
  expect(await image.evaluate(async (el: HTMLImageElement) => {
    await el.decode();
    return el.naturalWidth;
  })).toBeGreaterThan(0);
});
