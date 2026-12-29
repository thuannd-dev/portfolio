import { test, expect } from '@playwright/test';
import { PROJECT_DIAGRAMS } from '../../src/components/mdx/architecture/diagram-configs';
import { expectNodeInFrame } from './helpers/diagram';
import { expectFullscreenFit } from './helpers/fullscreen-fit';

const sizes = [[320, 568], [360, 640], [390, 844], [844, 390], [1366, 840]] as const;
test.use({ reducedMotion: 'reduce', hasTouch: true });

for (const [variant, config] of Object.entries(PROJECT_DIAGRAMS)) {
  const slug = variant === 'hybrid-graphrag' ? 'hybrid-graphrag-agent-platform' : variant;
  for (const view of config.views) {
    for (const [width, height] of sizes) {
      test(`fullscreen Fit · ${view.id} · ${width}×${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        const theme = width === 360 || width === 844 ? 'light' : 'dark';
        await page.addInitScript(t => localStorage.setItem('theme', t), theme);
        await page.goto('/projects/' + slug);
        await page.evaluate(() => document.fonts.ready);
        const fig = page.locator('figure').first();
        const open = fig.getByRole('button', { name: 'Expand diagram fullscreen' });
        if (config.views.length > 1) await fig.getByRole('tab', { name: view.label }).click();
        const dialog = page.getByRole('dialog');
        const ids = view.nodes.map(n => n.id);
        const scale = (size: number) => page.evaluate(s => {
          document.documentElement.style.setProperty('font-size', s + '%', 'important');
        }, size);

        await scale(200);
        await open.tap();
        await expect(dialog.getByRole('button', { name: 'Close fullscreen diagram' })).toBeFocused();
        for (const size of [200, 100, 125, 150, 200]) {
          await test.step(size + '%', async () => {
            await scale(size);
            await expectFullscreenFit(dialog, ids);
          });
        }

        await dialog.getByRole('button', { name: 'Zoom in diagram' }).tap();
        await dialog.getByRole('button', { name: 'Reset zoom and pan' }).tap();
        await expectFullscreenFit(dialog, ids);

        if (width < 400) {
          const hint = dialog.getByText('Drag to pan', { exact: true });
          if (await hint.isVisible()) {
            const overlaps = await hint.evaluate(el => {
              const box = el.getBoundingClientRect();
              return [...el.parentElement!.querySelectorAll('[data-node-id] text')].some(text => {
                const r = text.getBoundingClientRect();
                return r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top;
              });
            });
            expect(overlaps).toBe(false);
          }
          for (const name of ['Diagram', 'Steps', 'Zoom in diagram', 'Zoom out diagram',
            'Fit diagram to frame', 'Close fullscreen diagram']) {
            const box = await dialog.getByRole('button', { name, exact: true }).boundingBox();
            expect(box?.width).toBeGreaterThanOrEqual(40);
            expect(box?.height).toBeGreaterThanOrEqual(40);
          }
          for (const id of [ids[0], ids[Math.floor(ids.length / 2)], ids.at(-1)!]) {
            await dialog.locator('[data-node-id="' + id + '"]').tap();
            await expectNodeInFrame(dialog, id);
            const clear = dialog.getByRole('button', { name: 'Clear selected component' });
            await clear.tap();
            await expectFullscreenFit(dialog, ids);
          }
        }
        await dialog.getByRole('button', { name: 'Steps', exact: true }).tap();
        const last = view.nodes.at(-1)!;
        await dialog.getByRole('button', { name: 'Locate ' + last.title, exact: true }).tap();
        await expectNodeInFrame(dialog, last.id);
        await scale(100);
        await expectNodeInFrame(dialog, last.id);
        await page.keyboard.press('Escape');
        await expect(open).toBeFocused();
        await expectNodeInFrame(fig, last.id);
      });
    }
  }
}
