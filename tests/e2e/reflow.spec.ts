import { expect, test, type Page } from '@playwright/test';
import { profile } from '../../src/data/profile';

const routes = [
  '/',
  '/contact',
  '/projects',
  '/articles',
  '/uses',
  '/projects/hybrid-graphrag-agent-platform',
  '/projects/study-hub',
  '/articles/react-agent-and-mcp-tool-engine',
];
const viewports = [
  [320, 568],
  [375, 812],
  [390, 844],
  [768, 1024],
  [1024, 600],
  [1366, 768],
  [1920, 1080],
];
const pill = '#intro h1 span[class*="accent-highlight-bg"]';
const targets = [
  'header a',
  'aside a',
  '#experience li > span:last-child',
  '#skills .group > div:first-of-type > span:first-child',
  'header button',
  'main a',
  'main button',
  'footer a',
  'form input:not([name="website"])',
  'form textarea',
  '#contact-result span',
  '#experience .uppercase',
  '#highlights .tabular-nums',
  'main :is(h1,h2,h3,h4)',
  'article header span.rounded-full',
  'article figure figcaption',
  pill,
].join(',');

// Text-only scaling. Keep the layout viewport fixed (different from browser zoom).
async function scale(page: Page, percent: number, noJS = false) {
  await page.evaluate(
    async ({ value, noJS }) => {
      const style =
        document.querySelector('#test-font') ??
        document.head.appendChild(document.createElement('style'));
      style.id = 'test-font';
      style.textContent = 'html { font-size: ' + value + '% !important }';
      await document.fonts.ready;
      if (!noJS)
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        );
    },
    { value: percent, noJS }
  );
}

async function checkWidth(page: Page, percent: number, selector = targets) {
  const metrics = await page.evaluate((selector) => {
    const root = document.documentElement;
    const describe = (el: Element) => ({
      tag: el.tagName,
      classes: el.getAttribute('class'),
      rect: el.getBoundingClientRect().toJSON(),
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    });
    const issues = [];
    for (const el of document.querySelectorAll(selector)) {
      if (
        !el.getBoundingClientRect().width ||
        el.closest('pre,[data-diagram-stage],.sr-only') ||
        getComputedStyle(el).visibility === 'hidden'
      )
        continue;
      const rect = el.getBoundingClientRect();
      let parent = el.parentElement;
      let overflowing: Element | null = null;
      let clipped = false;
      while (parent && parent !== root) {
        const box = parent.getBoundingClientRect();
        if (parent.scrollWidth > parent.clientWidth + 1) overflowing ??= parent;
        if (
          getComputedStyle(parent).overflowX !== 'visible' &&
          (rect.left < box.left - 1 || rect.right > box.right + 1)
        ) {
          clipped = true;
          break;
        }
        parent = parent.parentElement;
      }
      if (
        rect.left < -1 ||
        rect.right > root.clientWidth + 1 ||
        clipped ||
        (el.clientWidth &&
          el.scrollWidth > el.clientWidth + 1 &&
          el.matches(
            'button,.btn-tactile,[href^="mailto:"],footer a,span,figcaption,h1,h2,h3,h4,.tabular-nums'
          ))
      ) {
        issues.push({
          element: describe(el),
          parent: describe((clipped ? parent : overflowing) ?? el.parentElement ?? root),
        });
      }
    }
    return {
      route: location.pathname,
      theme: root.classList.contains('light') ? 'light' : 'dark',
      width: root.clientWidth,
      documentWidth: root.scrollWidth,
      issues,
    };
  }, selector);
  if (metrics.documentWidth <= metrics.width + 1 && !metrics.issues.length) return;
  const id = metrics.width + '-' + percent + '-' + test.info().errors.length;
  await test.info().attach(id + '.json', {
    body: JSON.stringify({ ...metrics, percent }, null, 2),
    contentType: 'application/json',
  });
  const top = metrics.issues[0]?.element.rect.top ?? 0;
  await page.evaluate(
    (top) => window.scrollBy({ top: top - innerHeight / 3, behavior: 'instant' }),
    top
  );
  await test
    .info()
    .attach(id + '.png', { body: await page.screenshot(), contentType: 'image/png' });
  expect
    .soft(
      metrics.issues.length + Math.max(0, metrics.documentWidth - metrics.width - 1),
      JSON.stringify({ ...metrics, percent, issues: metrics.issues.slice(0, 1) })
    )
    .toBe(0);
}

test.use({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' });
for (const theme of ['dark', 'light'] as const) {
  test('Text reflow and viewport controls in ' + theme, async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
    for (const route of routes) {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto(route, { waitUntil: 'networkidle' });
      await expect(page.locator('html')).toHaveClass(new RegExp('\\b' + theme + '\\b'));
      if (route === '/') await expect(page.locator(pill)).toHaveText(profile.disciplines[0]);
      for (const [width, height] of viewports) {
        await page.setViewportSize({ width, height });
        for (const percent of [100, 125, 150, 200]) {
          await scale(page, percent);
          await checkWidth(page, percent);
        }
        await page.locator('#test-font').evaluate((el) => el.remove());
      }
    }
  });
}

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`Study-Hub fits every frame when text returns from 200% to 100% (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('/projects/study-hub', { waitUntil: 'networkidle' });
    const caption = page.locator('article figure figcaption').filter({ hasText: 'CacheRepository' });
    await expect(caption).toBeVisible();

    for (const width of [320, 375, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const samples = await caption.evaluate(async (el) => {
        const root = document.documentElement;
        const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        const measure = () => ({
          page: root.scrollWidth,
          viewport: root.clientWidth,
          text: el.scrollWidth,
          box: el.clientWidth,
          font: getComputedStyle(el).fontSize,
        });
        root.style.setProperty('font-size', '200%', 'important');
        await document.fonts.ready;
        for (let i = 0; i < 6; i++) await frame();
        const large = measure();

        // Waiting for a settled layout here would miss the one-frame overflow.
        root.style.setProperty('font-size', '100%', 'important');
        const frames = [];
        for (let i = 0; i < 12; i++) {
          await frame();
          frames.push(measure());
        }
        root.style.removeProperty('font-size');
        return { large, frames };
      });
      expect(samples.large.font).toBe('24px');
      expect(samples.frames.at(-1)?.font).toBe('12px');
      const overflow = samples.frames.flatMap((sample, index) =>
        sample.page > sample.viewport || sample.text > sample.box
          ? [{ frame: index + 1, ...sample }]
          : []
      );
      expect.soft(overflow, `Transient overflow at ${width}px`).toEqual([]);
    }
  });
}

test('200% menu, stable About copy and contact error actions', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          document.body.dataset.copied = text;
        },
      },
    })
  );
  await page.goto('/', { waitUntil: 'networkidle' });
  await scale(page, 200);
  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await expect(page.getByRole('button', { name: 'Close navigation menu' })).toBeFocused();
  await checkWidth(page, 200, '#mobile-nav-drawer :is(button,a,span)');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const copy = page.locator('#about button').filter({ hasText: profile.email });
  const size = await copy.boundingBox();
  await copy.click();
  const copied = page.getByRole('button', { name: 'Copied Email!' });
  await expect(copied).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-copied', profile.email);
  await expect
    .poll(() => copied.boundingBox())
    .toMatchObject({ width: size!.width, height: size!.height });
  await checkWidth(page, 200);
  await page.goto('/contact', { waitUntil: 'networkidle' });
  await scale(page, 200);
  await page.locator('form button[type=submit]').click();
  await expect(page.locator('#contact-result a')).toHaveAttribute(
    'href',
    'mailto:' + profile.email
  );
  await checkWidth(page, 200);
  await page.locator('#contact-result button').click();
  await expect(page.locator('body')).toHaveAttribute('data-copied', profile.email);
  await page.locator('#contact-message').fill('ậ'.repeat(4000));
  await page.locator('#contact-name').fill('Nguyễn An');
  await page.locator('#contact-email').fill('qa@example.com');
  await checkWidth(page, 200);
  const message = 'Không thể gửi thư. Vui lòng liên hệ qua ' + 'ậ'.repeat(80) + '@example.com';
  await page.route('**/api/contact', (route) =>
    route.fulfill({
      status: 503,
      json: { ok: false, code: 'MAIL_NOT_CONFIGURED', error: message },
    })
  );
  await page.locator('form button[type=submit]').click();
  await expect(page.locator('#contact-result')).toContainText(message);
  await checkWidth(page, 200);
});

test('200% mailto fallback without JavaScript', async ({ browser }) => {
  const page = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 568 },
  });
  try {
    for (const route of ['/', '/contact']) {
      await page.goto(route);
      await scale(page, 200, true);
      const scope = page.locator(route === '/' ? '#about' : 'main');
      await expect(
        scope.locator('a[href^="mailto:"]').filter({ hasText: profile.email })
      ).toHaveAttribute('href', 'mailto:' + profile.email);
      await expect(scope.locator('button').filter({ hasText: /copy|@/i })).toHaveCount(0);
      await checkWidth(page, 200);
    }
  } finally {
    await page.close();
  }
});

test('All four animated disciplines fit at 200% at their normal cadence', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await scale(page, 200);
  expect(profile.disciplines).toHaveLength(4);
  for (const text of profile.disciplines) {
    const active = page.locator(pill).filter({ hasText: text });
    await expect(active).toHaveCSS('opacity', '1', { timeout: 16000 });
    await checkWidth(page, 200, pill + ', #intro h1 span.inline-grid');
  }
});
