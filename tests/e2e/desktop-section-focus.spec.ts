import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { profile } from '../../src/data/profile';

test.use({ viewport: { width: 1366, height: 840 }, reducedMotion: 'reduce' });

async function openSidebar(page: Page, path: string) {
  await page.goto(path, { waitUntil: 'networkidle' });
  await expect(page.locator('aside[data-sidebar-ready="true"]')).toHaveCount(1);
}

for (const start of ['/', '/contact']) {
  test('keyboard section links from ' + start, async ({ page }) => {
    const nav = page.getByRole('navigation', { name: 'Site sections' });
    for (const id of ['projects', 'experience', 'skills', 'about']) {
      await openSidebar(page, start);
      const link = nav.locator('a[href="/#' + id + '"]');
      const heading = page.locator('#' + id + '-heading');
      await link.focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new RegExp('/#' + id + '$'));
      await expect(heading).toBeFocused();
      await expect(heading).toHaveCSS('outline-style', 'solid');
      await expect(link).toHaveAttribute('aria-current', 'location');
      await expect(heading).toBeInViewport();
      const top = await page.locator('#' + id).evaluate(el => el.getBoundingClientRect().top);
      expect(Math.abs(top - 80)).toBeLessThan(1);
      // Activating the same hash again must also transfer focus.
      await link.focus();
      await page.keyboard.press('Enter');
      await expect(heading).toBeFocused();
      await page.keyboard.press('Tab');
      const next = id === 'experience'
        ? page.getByRole('button', { name: 'All', exact: true })
        : page.locator(id === 'projects' ? '#projects a[href="/projects"]' : '#about a[href="/uses"]');
      await expect(next).toBeFocused();
      if (start === '/contact') {
        await page.goBack();
        await expect(page).toHaveURL(/\/contact$/);
      }
    }
  });
}

test('pointer activation leaves section focus alone and footer exposes its group', async ({ page }) => {
  await openSidebar(page, '/contact');
  const group = page.getByRole('contentinfo').getByRole('group', { name: 'Social profiles' });
  await expect(group).toBeVisible();
  await expect(group.getByRole('link')).toHaveCount(profile.socials.length);
  for (const social of profile.socials) {
    await expect(group.getByRole('link', { name: social.label })).toHaveAttribute('href', social.href);
  }
  const audit = await new AxeBuilder({ page }).include('footer').withRules(['aria-prohibited-attr']).analyze();
  expect([...audit.violations, ...audit.incomplete]).toEqual([]);
  const projects = page.locator('aside nav a[href="/#projects"]');
  await projects.click();
  await expect(page).toHaveURL(/\/#projects$/);
  await expect(projects).toHaveAttribute('aria-current', 'location');
  await expect(page.locator('#projects-heading')).not.toBeFocused();
});

test('new focus wins while a section request is pending', async ({ page }) => {
  await openSidebar(page, '/');
  const projects = page.locator('aside nav a[href="/#projects"]');
  const experience = page.locator('aside nav a[href="/#experience"]');
  await projects.focus();
  // A keyboard-equivalent activation and immediate focus change in the
  // same task exercise cancellation before Next can settle its scroll.
  await projects.evaluate((link: HTMLAnchorElement) => {
    link.click();
    document.querySelector<HTMLElement>('aside nav a[href="/#experience"]')!.focus();
  });
  await expect(page).toHaveURL(/\/#projects$/);
  await expect(projects).toHaveAttribute('aria-current', 'location');
  await page.evaluate(() => new Promise<void>(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
  await expect(experience).toBeFocused();
});

test('Shift+Tab from Projects returns to the preceding link', async ({ page }) => {
  await openSidebar(page, '/');
  await page.locator('aside nav a[href="/#projects"]').press('Enter');
  await expect(page.locator('#projects-heading')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('a[href="#highlights"]')).toBeFocused();
});

test('Ctrl+Enter opens a new page without moving the original focus', async ({ page, context }) => {
  await openSidebar(page, '/contact');
  const projects = page.locator('aside nav a[href="/#projects"]');
  await projects.focus();
  const opened = context.waitForEvent('page');
  await page.keyboard.press('Control+Enter');
  const other = await opened;
  await expect(other).toHaveURL(/\/#projects$/);
  await other.close();
  await expect(page).toHaveURL(/\/contact$/);
  await expect(projects).toBeFocused();
});

test('Tab cancels deferred focus during navigation from Contact', async ({ page }) => {
  // Hold the home route, including prefetches, until the user has moved on.
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(url => url.pathname === '/', async route => {
    await gate;
    await route.continue();
  });
  await page.goto('/contact');
  const experience = page.locator('aside nav a[href="/#experience"]');
  try {
    await expect(page.locator('aside nav a[href="/contact"]')).toHaveAttribute('aria-current', 'page');
    await page.locator('aside nav a[href="/#projects"]').press('Enter');
    await page.keyboard.press('Tab');
    await expect(experience).toBeFocused();
  } finally {
    release();
  }
  await expect(page).toHaveURL(/\/#projects$/);
  await expect(page.locator('#projects-heading')).toBeInViewport();
  await page.waitForLoadState('networkidle');
  await expect(experience).toBeFocused();
});

test('a blocked heading focus leaves no keyboard style behind', async ({ page }) => {
  await openSidebar(page, '/');
  const heading = page.locator('#projects-heading');
  const original = await heading.getAttribute('class');
  await heading.evaluate(el => el.setAttribute('inert', ''));
  await page.locator('aside nav a[href="/#projects"]').press('Enter');
  await expect(page).toHaveURL(/\/#projects$/);
  await expect(heading).toBeInViewport();
  await page.evaluate(() => new Promise<void>(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
  await expect(heading).not.toBeFocused();
  expect(await heading.getAttribute('class')).toBe(original);
});

test.describe('normal motion', () => {
  test.use({ reducedMotion: 'no-preference' });
  test('keyboard and pointer settle at the same section offset', async ({ page }) => {
    for (const method of ['Enter', 'click']) {
      await openSidebar(page, '/contact');
      const link = page.locator('aside nav a[href="/#projects"]');
      if (method === 'Enter') await link.press('Enter');
      else await link.click();
      await expect(page).toHaveURL(/\/#projects$/);
      const heading = page.locator('#projects-heading');
      if (method === 'Enter') await expect(heading).toBeFocused();
      else await expect(heading).not.toBeFocused();
      await expect.poll(() => page.locator('#projects').evaluate(async section => {
        for (let i = 0; i < 4; i++) {
          await new Promise(requestAnimationFrame);
          if (Math.abs(section.getBoundingClientRect().top - 80) >= 1) return false;
        }
        return true;
      })).toBe(true);
    }
  });
});
