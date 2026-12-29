import { expect, test } from '@playwright/test';

const enabled = process.env.CSP_REPORT_ONLY === '1';
const path = '/api/csp-report';
const mime = 'application/reports+json';
const policy = "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; " +
  "form-action 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; " +
  "font-src 'self'; connect-src 'self'; report-to csp";

test('CSP headers agree with the build switch on every document', async ({ request, baseURL }) => {
  const sitemap = await (await request.get('/sitemap.xml')).text();
  const paths = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => new URL(m[1]).pathname);
  expect(paths).toHaveLength(12);
  for (const url of [...paths, '/missing-6b']) {
    const res = await request.get(url);
    const values = (key: string) => res.headersArray()
      .filter(h => h.name.toLowerCase() === key).map(h => h.value);
    expect(values('content-security-policy')).toEqual([]);
    expect(values('reporting-endpoints')).toEqual(enabled ? ['csp="' + baseURL + path + '"'] : []);
    expect(values('content-security-policy-report-only')).toEqual(enabled ? [policy] : []);
  }
});

test('CSP collector handles bounded local fixtures and rejects other methods', async ({ request, baseURL }) => {
  expect(baseURL).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  const item = {
    type: 'csp-violation', url: baseURL + '/contact?secret=do-not-log',
    body: { effectiveDirective: 'script-src-elem', disposition: 'report', blockedURL: 'inline',
      sample: 'do-not-log', referrer: 'do-not-log' },
  };
  const batch = JSON.stringify([item]);
  for (const method of ['GET', 'HEAD', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const res = await request.fetch(path, { method, maxRedirects: 0 });
    expect(res.status()).toBe(405);
    expect(res.headers().allow).toBe('POST');
    expect(res.headers()['cache-control']).toBe('no-store');
  }
  const fixtures: [string, number, string?][] = [
    [batch, 204], [batch, 204, mime + '; charset=utf-8'], [batch, 415, 'application/json'],
    ['{', 400], ['{}', 400], ['[]', 400], ['[null]', 400],
    [batch.replace('script-src-elem', 'unknown'), 400],
    [batch.replace('csp-violation', 'other'), 400],
    [batch.replace('127.0.0.1', 'example.org'), 400],
    [JSON.stringify(Array(33).fill(item)), 400],
    [batch.padEnd(16384), 204], [batch.padEnd(16385), 413],
  ];
  for (const [data, expected, type = mime] of fixtures) {
    const res = await request.post(path, { headers: { 'Content-Type': type }, data, maxRedirects: 0 });
    expect(res.status(), 'collector contract ' + expected).toBe(enabled ? expected : 404);
    expect(res.headers()['cache-control']).toBe('no-store');
    expect(await res.text()).toBe('');
    expect(res.headers()['set-cookie']).toBeUndefined();
  }
});

test('inline violations only report and do not block hydration', async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', e => {
      if (e.blockedURI === 'inline') {
        const root = document.documentElement;
        root.dataset.csp = (root.dataset.csp || '') + e.disposition + '/' + e.effectiveDirective + ' ';
      }
    });
  });
  await page.goto('/contact', { waitUntil: 'networkidle' });
  const html = page.locator('html');
  if (enabled) {
    await expect(html).toHaveAttribute('data-csp', /report\/script-src/);
    expect(await html.getAttribute('data-csp')).not.toContain('enforce/');
  } else {
    expect(await html.getAttribute('data-csp')).toBeNull();
  }
  const toggle = page.getByRole('button', { name: /^Switch to (light|dark) mode$/ });
  await expect(toggle).toHaveCount(1);
  const label = await toggle.getAttribute('aria-label');
  await toggle.click();
  await expect(toggle).not.toHaveAttribute('aria-label', label!);
});
