import { expect, test, type Locator } from '@playwright/test';

// A computed outline can still be clipped. Check the painted edges in a
// real screenshot, including the part outside the rotated link's own box.
async function checkRing(link: Locator) {
  const box = (await link.boundingBox())!;
  const clip = {
    x: Math.floor(box.x) - 5, y: Math.floor(box.y) - 3,
    width: Math.ceil(box.width) + 11, height: Math.ceil(box.height) + 7,
  };
  const png = await link.page().screenshot({ clip, animations: 'disabled', scale: 'css' });
  const edges = await link.evaluate(async (a, data) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + data;
    await img.decode();
    const { width: w, height: h } = img;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    ctx.fillStyle = getComputedStyle(a).getPropertyValue('--accent-primary').trim();
    ctx.fillRect(0, 0, 1, 1);
    const color = ctx.getImageData(0, 0, 1, 1).data;
    function painted(x: number, y: number, dx: number, dy: number) {
      for (let i = 0; i < 6; i++) {
        const offset = 4 * ((y + i * dy) * w + x + i * dx);
        if ([0, 1, 2].every(k => Math.abs(pixels[offset + k] - color[k]) <= 8)) return true;
      }
      return false;
    }
    const x = Math.floor(w / 2);
    const y = Math.floor(h / 2);
    return [painted(0, y, 1, 0), painted(w - 1, y, -1, 0),
      painted(x, 0, 0, 1), painted(x, h - 1, 0, -1)];
  }, png.toString('base64'));
  expect(edges, 'left, right, top, bottom').toEqual([true, true, true, true]);
}

for (const theme of ['dark', 'light']) {
  test('sidebar paints focus without changing pointer state · ' + theme, async ({ page }) => {
    await page.addInitScript(t => localStorage.setItem('theme', t), theme);
    await page.goto('/contact');
    await page.evaluate(() => document.fonts.ready);
    const nav = page.getByRole('navigation', { name: 'Site sections' });
    const contact = nav.getByRole('link', { name: 'Contact' });
    const uses = nav.getByRole('link', { name: 'Uses' });
    const marker = contact.locator('span[aria-hidden]');
    const markerPainted = () => marker.evaluate(el => {
      const r = el.getBoundingClientRect();
      const n = el.closest('nav')!.getBoundingClientRect();
      return r.width > 0 && r.left >= n.left && r.right <= n.right &&
        getComputedStyle(el).opacity === '1';
    });
    for (const height of [840, 600, 768, 839, 841, 900, 390, 320]) {
      await page.setViewportSize({ width: height === 839 ? 1024 : 1366, height });
      await uses.focus();
      await page.keyboard.press('Tab');
      await expect(contact).toBeFocused();
      await checkRing(contact);
      const columns = await nav.locator('a').evaluateAll(links =>
        new Set(links.map(a => Math.round(a.getBoundingClientRect().x))).size);
      await expect.poll(markerPainted).toBe(columns === 1);
      await page.keyboard.press('Shift+Tab');
      await expect(uses).toBeFocused();
      await checkRing(uses);
      await expect.poll(markerPainted).toBe(false);
      await expect(nav).toHaveJSProperty('scrollTop', 0);
    }
    await page.setViewportSize({ width: 1366, height: 840 });
    await contact.click();
    expect(await contact.evaluate(a => a.matches(':focus-visible'))).toBe(false);
    await expect.poll(markerPainted).toBe(false);
    await page.emulateMedia({ forcedColors: 'active' });
    await uses.focus();
    await page.keyboard.press('Tab');
    await expect(contact).toBeFocused();
    await expect(contact).toHaveCSS('outline-style', 'solid');
  });
}
