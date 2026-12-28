import { expect, test } from '@playwright/test';

test('all desktop labels fit without scrolling across height and text-size changes', async ({
  page,
}) => {
  await page.goto('/contact');
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const nav = page.getByRole('navigation', { name: 'Site sections' });
  await expect(nav.getByRole('link')).toHaveCount(7);
  await expect(nav.getByRole('link', { name: 'Contact' })).toHaveAttribute('aria-current', 'page');

  // Measure before interacting. Playwright clicks would scroll a clipped link into view.
  const heights = [
    840, 841, 850, 864, 880, 889, 890, 899, 900, 901, 917, 1016, 1080,
    839, 768, 760, 759, 660, 659, 600, 599, 540, 480, 426, 425, 390, 320,
  ];
  for (const scale of [100, 125, 150, 200, 100]) {
    await page.evaluate((percent) => {
      document.documentElement.style.setProperty('font-size', percent + '%', 'important');
    }, scale);
    for (const height of heights) {
      await page.setViewportSize({ width: 1366, height });
      const failures = await nav.evaluate((menu) => {
        const box = menu.getBoundingClientRect();
        const errors: string[] = [];
        if (menu.scrollHeight > menu.clientHeight || menu.scrollTop) errors.push('scroll');
        const links = Array.from(menu.querySelectorAll('a'));
        for (const link of links) {
          // Ignore the absolutely positioned decorative active marker.
          const label = document.createTreeWalker(link, NodeFilter.SHOW_TEXT).nextNode();
          if (!label) throw new Error('Missing sidebar label');
          const range = document.createRange();
          range.selectNodeContents(label);
          const text = range.getBoundingClientRect();
          const bounds = link.getBoundingClientRect();
          if (
            [text, bounds].some((r) =>
              r.width <= 0 || r.height <= 0 || r.top < box.top - 0.5 ||
              r.bottom > box.bottom + 0.5 || r.left < box.left - 0.5 || r.right > box.right + 0.5
            )
          ) errors.push(link.textContent ?? 'link');
        }
        const resume = menu.closest('aside')?.querySelector('a[href="/resume.pdf"]');
        if (!resume || resume.getBoundingClientRect().bottom > innerHeight) errors.push('resume');
        return errors;
      });
      expect(failures, `${scale}% at 1366×${height}`).toEqual([]);
    }
  }
});

test('Contact stays reachable by keyboard and pointer across the 840px breakpoint', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 839 });
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Site sections' });
  const contact = nav.getByRole('link', { name: 'Contact' });
  await nav.getByRole('link', { name: 'Uses' }).focus();
  await page.setViewportSize({ width: 1024, height: 840 });
  await page.keyboard.press('Tab');
  await expect(contact).toBeFocused();
  // IntersectionObserver rounds the 24.5px-wide rotated link to device pixels.
  // Compare the actual vertical edges, including the link padding, before click.
  const expectFullyVisible = async () => {
    const clearance = await contact.evaluate((link) => {
      const box = link.getBoundingClientRect();
      const clip = link.closest('nav')!.getBoundingClientRect();
      return Math.min(box.top - clip.top, clip.bottom - box.bottom);
    });
    expect(clearance).toBeGreaterThanOrEqual(0);
  };
  await expectFullyVisible();
  await expect(nav).toHaveJSProperty('scrollTop', 0);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/contact$/);
  await page.goBack();
  await page.setViewportSize({ width: 1366, height: 864 });
  await expectFullyVisible();
  await contact.click();
  await expect(page).toHaveURL(/\/contact$/);
});

test('wider glyph advances at 840px do not hide Contact or trigger focus scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 840 });
  await page.goto('/contact');
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const nav = page.getByRole('navigation', { name: 'Site sections' });
  const contact = nav.getByRole('link', { name: 'Contact' });

  // An extra 0.4px per character reproduces the Linux failure on Windows.
  // Apply it after font load so this also exercises a live layout change.
  await nav.getByRole('link').evaluateAll((links) => {
    for (const link of links) {
      link.style.letterSpacing = 'calc(0.18em + 0.4px)';
    }
  });
  const checkFit = async () => {
    const overflow = await nav.evaluate((menu) => {
      const clip = menu.getBoundingClientRect();
      const edges = Array.from(menu.querySelectorAll('a')).flatMap((link) => {
        const box = link.getBoundingClientRect();
        const text = document.createRange();
        text.selectNodeContents(document.createTreeWalker(link, NodeFilter.SHOW_TEXT).nextNode()!);
        const label = text.getBoundingClientRect();
        return [clip.top - box.top, box.bottom - clip.bottom, box.top - label.top, label.bottom - box.bottom];
      });
      return Math.max(menu.scrollTop, menu.scrollHeight - menu.clientHeight, ...edges);
    });
    expect(overflow).toBe(0);
  };
  await checkFit();
  await nav.getByRole('link', { name: 'Uses' }).focus();
  await page.keyboard.press('Tab');
  await expect(contact).toBeFocused();
  await checkFit();
});
