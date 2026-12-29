import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { profile } from '../../src/data/profile';

test.use({ viewport: { width: 1366, height: 840 }, reducedMotion: 'reduce' });

for (const start of ['/', '/contact']) {
  test('keyboard section links from ' + start, async ({ page }) => {
    const nav = page.getByRole('navigation', { name: 'Site sections' });
    for (const id of ['projects', 'experience', 'skills', 'about']) {
      await page.goto(start, { waitUntil: 'networkidle' });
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
  await page.goto('/contact', { waitUntil: 'networkidle' });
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
  await page.goto('/', { waitUntil: 'networkidle' });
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
