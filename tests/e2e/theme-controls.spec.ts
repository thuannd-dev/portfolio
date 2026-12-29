import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const button = (page: Page) => page.getByRole('button', { name: 'Theme preferences' });
const quick = (page: Page) => page.getByRole('button', { name: /^Switch to (dark|light) mode$/ });
const radio = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });

test.use({ colorScheme: 'light', reducedMotion: 'reduce' });

test('keyboard selection, same-color return to System and dismissal', async ({ page }) => {
  await page.goto('/');
  await expect(quick(page)).toHaveAccessibleName('Switch to dark mode');
  const opener = button(page);
  await opener.focus();
  await page.keyboard.press('Enter');
  await expect(opener).toHaveAttribute('aria-expanded', 'true');
  await expect(radio(page, 'System')).toBeFocused();
  await expect(radio(page, 'System')).toBeChecked();
  await expect(radio(page, 'System')).toHaveAccessibleDescription('Light');
  await page.keyboard.press('ArrowDown');
  await expect(radio(page, 'Light')).toBeChecked();
  await expect.poll(() => page.evaluate(() => localStorage.theme)).toBe('light');
  await page.keyboard.press('ArrowUp');
  await expect(radio(page, 'System')).toBeChecked();
  await expect.poll(() => page.evaluate(() => localStorage.theme)).toBe('system');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(quick(page)).toHaveAccessibleName('Switch to light mode');
  await expect(radio(page, 'System')).toHaveAccessibleDescription('Dark');
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await expect(opener).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Space');
  await expect(radio(page, 'System')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(quick(page)).toBeFocused();
  await expect(opener).toHaveAttribute('aria-expanded', 'false');

  await opener.click();
  await quick(page).click();
  await expect(quick(page)).toBeFocused();
  await expect(quick(page)).toHaveAccessibleName('Switch to dark mode');
  await expect(opener).toHaveAttribute('aria-expanded', 'false');
  await opener.click();
  await expect(radio(page, 'Light')).toBeChecked();
  await page.locator('h1').click();
  await expect(opener).not.toBeFocused();
  await expect(opener).toHaveAttribute('aria-expanded', 'false');
});

test('mobile drawer and desktop handoff leave no stale preferences panel', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/contact');
  await expect(quick(page)).toHaveCount(1);
  await button(page).click();
  await expect(radio(page, 'System')).toBeFocused();
  const menu = page.getByRole('button', { name: 'Open navigation menu' });
  await menu.click();
  await expect(page.locator('#mobile-nav-drawer')).toBeVisible();
  await expect(page.locator('input[type="radio"]:visible')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  for (const width of [1024, 1023, 1366]) {
    await button(page).click();
    await expect(radio(page, 'System')).toBeFocused();
    await page.setViewportSize({ width, height: 768 });
    await expect(button(page)).toHaveCount(1);
    await expect(quick(page)).toHaveCount(1);
    await expect(page.locator('button[aria-label="Theme preferences"][aria-expanded=true]')).toHaveCount(0);
  }
  await button(page).click();
  await page.locator('aside a[href="/articles"]').click();
  await expect(page).toHaveURL(/\/articles$/);
  await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
});

test('theme controls fit small screens and enlarged text without scrolling the document', async ({ page }) => {
  await page.goto('/');
  await expect(quick(page)).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[320, 568], [340, 680], [375, 812], [390, 844], [414, 896], [844, 390], [1024, 600], [1366, 768]]) {
    await page.setViewportSize({ width, height });
    await button(page).click();
    await expect(radio(page, 'System')).toBeFocused();
    for (const size of [100, 125, 150, 200, 100]) {
      const errors = await page.evaluate(async size => {
        const root = document.documentElement;
        root.style.fontSize = size + '%';
        const errors: string[] = [];
        for (let frame = 0; frame < 3; frame++) {
          await new Promise(requestAnimationFrame);
          const panel = document.querySelector('fieldset')!.parentElement!;
          if (root.scrollWidth > root.clientWidth) errors.push('document');
          const wordmark = document.querySelector('#mobile-site-header a span.truncate')!;
          if (innerWidth >= 340 && innerWidth < 1024 &&
              (!wordmark.clientWidth || wordmark.scrollWidth > wordmark.clientWidth)) {
            errors.push('clipped wordmark');
          }
          if (panel.scrollWidth > panel.clientWidth) errors.push('panel');
          for (const el of [panel, ...panel.querySelectorAll('label, input, span'),
            ...document.querySelectorAll('button[aria-label^="Switch to"], button[aria-label="Theme preferences"], #mobile-site-header button')]) {
            const rect = el.getBoundingClientRect();
            if (rect.width === 0) continue;
            if (rect.left < 0 || rect.right > root.clientWidth || rect.top < 0 ||
                rect.bottom > innerHeight || el.scrollWidth > el.clientWidth + 1) {
              errors.push(el.getAttribute('aria-label') || el.textContent || 'control');
            }
          }
        }
        return errors;
      }, size);
      expect(errors, width + 'px / ' + size + '%').toEqual([]);
    }
    await page.keyboard.press('Escape');
  }
});

for (const colorScheme of ['light', 'dark'] as const) {
  test('preferences accessibility and forced-color focus · ' + colorScheme, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/uses');
    await expect(quick(page)).toHaveCount(1);
    await button(page).click();
    await expect(radio(page, 'System')).toBeFocused();
    const axe = await new AxeBuilder({ page }).include('fieldset')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(axe.violations).toEqual([]);
    await page.emulateMedia({ forcedColors: 'active' });
    await page.keyboard.press('ArrowDown');
    const light = radio(page, 'Light');
    await expect(light).toBeFocused();
    await expect(light).toBeChecked();
    expect(await light.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe('none');
  });
}

test('system palette changes in place on the live Hero, then respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const canvas = page.locator('#intro canvas');
  await expect(canvas).toHaveCount(1);
  const original = await canvas.elementHandle();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(quick(page)).toHaveAccessibleName('Switch to light mode');
  await expect(page.locator('#intro [style*="radial-gradient"]').first()).toHaveCSS('background-image', /124, 240, 176/);
  expect(await canvas.evaluate((el, previous) => el === previous, original)).toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(canvas).toHaveCount(0);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(quick(page)).toHaveAccessibleName('Switch to dark mode');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(canvas).toHaveCount(1);
  await expect(page.locator('#intro [style*="radial-gradient"]').first()).toHaveCSS('background-image', /98, 201, 151/);
});
