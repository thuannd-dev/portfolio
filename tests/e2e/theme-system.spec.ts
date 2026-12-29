import { expect, test, type Page } from '@playwright/test';

type Palette = 'light' | 'dark';
const colors = { light: '#faf9f5', dark: '#0d0f0c' };
const backgrounds = { light: 'rgb(250, 249, 245)', dark: 'rgb(13, 15, 12)' };
const article = '/articles/hybrid-graphrag-qdrant-neo4j';

async function assertPalette(page: Page, color: Palette) {
  const root = page.locator('html');
  await expect(root).toHaveClass(new RegExp('\\b' + color + '\\b'));
  await expect(root).toHaveCSS('color-scheme', color);
  await expect(root).toHaveCSS('background-color', backgrounds[color]);
  await expect(page.getByRole('button', {
    name: color === 'dark' ? 'Switch to light mode' : 'Switch to dark mode',
  })).toHaveCount(1);
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(2);
  await expect.poll(() => page.evaluate(() => Array.from(
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
  ).filter(meta => matchMedia(meta.media).matches).map(meta => meta.content))).toEqual([colors[color]]);
}

test.use({ reducedMotion: 'reduce' });

for (const os of ['light', 'dark'] as const) {
  const other: Palette = os === 'dark' ? 'light' : 'dark';
  test('first visit follows system without storing a color · ' + os, async ({ page }) => {
    await page.emulateMedia({ colorScheme: os });
    await page.goto('/');
    await assertPalette(page, os);
    await page.emulateMedia({ colorScheme: other });
    await assertPalette(page, other);
    await page.emulateMedia({ colorScheme: os });
    await assertPalette(page, os);
    expect(await page.evaluate(() => localStorage.getItem('theme'))).toBeNull();
  });

  test('stored preference wins even before hydration · ' + os, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.emulateMedia({ colorScheme: os });
    await page.goto('/uses');
    await page.evaluate(color => localStorage.setItem('theme', color), other);
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/_next/static/**/*.js*', async route => {
      await gate;
      await route.continue();
    });
    await page.addInitScript(() => {
      const painted = new Set<string>();
      Object.assign(window, { painted });
      function sample() {
        if (document.body && getComputedStyle(document.documentElement).getPropertyValue('--bg-primary')) {
          painted.add(getComputedStyle(document.body).backgroundColor);
        }
        requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    });
    try {
      await page.goto('/', { waitUntil: 'commit' });
      await expect(page.locator('body')).toHaveCSS('background-color', backgrounds[other]);
      await expect(page.locator('html')).toHaveCSS('color-scheme', other);
      await expect(page.locator('[aria-label="Theme preferences"]:visible')).toHaveCount(1);
      await expect(page.locator(other === 'light' ? 'svg.lucide-moon:visible' : 'svg.lucide-sun:visible')).toHaveCount(1);
    } finally {
      release();
    }
    await page.waitForLoadState('load');
    await assertPalette(page, other);
    expect(await page.evaluate(() => [...(window as Window & { painted?: Set<string> }).painted!])).toEqual([backgrounds[other]]);
    await page.emulateMedia({ colorScheme: other });
    await page.emulateMedia({ colorScheme: os });
    await page.goto('/projects');
    await assertPalette(page, other);
    await page.goBack();
    await assertPalette(page, other);
    await page.reload();
    await assertPalette(page, other);
    expect(errors).toEqual([]);
  });

  test('no JS uses system for document and highlighted code · ' + os, async ({ browser, baseURL }) => {
    const page = await browser.newPage({ baseURL, javaScriptEnabled: false, colorScheme: os });
    try {
      await page.goto(article);
      for (const color of [os, other]) {
        await page.emulateMedia({ colorScheme: color });
        await expect(page.locator('html')).toHaveCSS('background-color', backgrounds[color]);
        await expect(page.locator('html')).toHaveCSS('color-scheme', color);
        await expect(page.locator('pre').first()).toHaveCSS('background-color',
          color === 'light' ? 'rgb(255, 255, 255)' : 'rgb(17, 21, 16)');
        const token = page.locator('pre span[style*="--shiki-light"]').first();
        const expected = await token.evaluate((el, mode) => {
          const probe = document.createElement('i');
          probe.style.color = getComputedStyle(el).getPropertyValue('--shiki-' + mode);
          el.append(probe);
          const result = getComputedStyle(probe).color;
          probe.remove();
          return result;
        }, color);
        await expect(token).toHaveCSS('color', expected);
      }
    } finally {
      await page.close();
    }
  });
}

test('storage unavailable preserves in-memory changes, system on reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    for (const key of ['getItem', 'setItem'] as const) {
      const old = Storage.prototype[key];
      Storage.prototype[key] = function (this: Storage, name: string, value?: string) {
        if (name === 'theme') throw new DOMException('Blocked', 'SecurityError');
        return Reflect.apply(old, this, [name, value]);
      };
    }
  });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await assertPalette(page, 'light');
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await assertPalette(page, 'dark');
  await page.reload();
  await assertPalette(page, 'light');
  expect(errors).toEqual([]);
});

test('same-origin tabs share manual preference and resolve System per tab', async ({ context, page }) => {
  const second = await context.newPage();
  await page.emulateMedia({ colorScheme: 'light' });
  await second.emulateMedia({ colorScheme: 'dark' });
  await Promise.all([page.goto('/'), second.goto('/uses')]);
  await assertPalette(page, 'light');
  await assertPalette(second, 'dark');
  await second.getByRole('button', { name: 'Switch to light mode' }).click();
  await expect.poll(() => page.evaluate(() => localStorage.theme)).toBe('light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.getByRole('button', { name: 'Theme preferences' }).click();
  await expect(page.getByRole('radio', { name: 'Light', exact: true })).toBeChecked();
  await page.getByRole('radio', { name: 'System', exact: true }).check();
  await assertPalette(second, 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await assertPalette(page, 'light');
  await assertPalette(second, 'dark');
});

test('manual choice matches browser chrome on every document and 404', async ({ page, request }) => {
  const map = await (await request.get('/sitemap.xml')).text();
  const paths = Array.from(map.matchAll(/<loc>(.*?)<\/loc>/g), ([, url]) => new URL(url).pathname);
  expect(paths).toHaveLength(12);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  for (const path of [...paths, '/missing-theme-7a']) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(path === '/missing-theme-7a' ? 404 : 200);
    const source = await response!.text();
    expect(source).toContain('media="(prefers-color-scheme: light)" content="#faf9f5"');
    expect(source).toContain('media="(prefers-color-scheme: dark)" content="#0d0f0c"');
    expect(source.match(/<button[^>]*aria-label="Theme preferences"[^>]*>/g)).toHaveLength(2);
    await assertPalette(page, 'dark');
    await expect(page.locator('meta[name="theme-color"][content="#0d0f0c"]')).toHaveCount(2);
  }
});
