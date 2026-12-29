import { test, expect, type Locator } from '@playwright/test';
import { PROJECT_DIAGRAMS } from '../../src/components/mdx/architecture/diagram-configs';
import { expectNodeInFrame } from './helpers/diagram';
import { expectFullscreenFit } from './helpers/fullscreen-fit';

const sizes = [[320, 568], [360, 640], [390, 844], [844, 390], [1366, 840]] as const;
test.use({ reducedMotion: 'reduce', hasTouch: true });

async function checkPanHint(dialog: Locator) {
  const hint = dialog.getByText('Drag to pan', { exact: true });
  if (!await hint.isVisible()) return;
  const overlaps = await hint.evaluate(el => {
    const box = el.getBoundingClientRect();
    return [...el.parentElement!.querySelectorAll('[data-node-id] text')].filter(text => {
      const r = text.getBoundingClientRect();
      return r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top;
    }).map(text => text.textContent);
  });
  expect(overlaps, 'Node labels under Drag to pan').toEqual([]);
}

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
            if (size > 100) await checkPanHint(dialog);
          });
        }

        await dialog.getByRole('button', { name: 'Zoom in diagram' }).tap();
        await dialog.getByRole('button', { name: 'Reset zoom and pan' }).tap();
        await expectFullscreenFit(dialog, ids);

        if (width < 400) {
          await checkPanHint(dialog);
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

for (const hasTouch of [true, false]) {
  test.describe(hasTouch ? 'touch' : 'mouse', () => {
    test.use({ hasTouch });

    for (const [variant, config] of Object.entries(PROJECT_DIAGRAMS)) {
      for (const view of config.views) {
        test('fullscreen toolbar boundaries · ' + view.id, async ({ page }) => {
          const slug = variant === 'hybrid-graphrag' ? 'hybrid-graphrag-agent-platform' : variant;
          await page.setViewportSize({ width: 639, height: 560 });
          await page.goto('/projects/' + slug);
          const fig = page.locator('figure').first();
          if (config.views.length > 1) await fig.getByRole('tab', { name: view.label }).click();
          await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
          await fig.getByRole('button', { name: 'Expand diagram fullscreen' }).click();
          const dialog = page.getByRole('dialog');
          const ids = view.nodes.map(node => node.id);
          const canvas = dialog.locator('[data-diagram-canvas]');
          for (const [width, height, size] of [
            [639, 560, 200], [625, 540, 200], [626, 540, 200], [639, 540, 200],
            [640, 540, 200], [673, 540, 200], [674, 540, 200], [738, 540, 200],
            [750, 560, 200], [844, 540, 200], [994, 540, 200], [1024, 540, 200],
            [518, 501, 150], [480, 568, 150], [480, 580, 150],
            [440, 501, 125], [420, 501, 125], [400, 501, 125], [360, 640, 125],
            [390, 844, 125], [320, 440, 100],
          ]) {
            await test.step(width + '×' + height + ' at ' + size + '%', async () => {
              await page.setViewportSize({ width, height });
              await page.evaluate(s => { document.documentElement.style.fontSize = s + '%'; }, size);
              await expectFullscreenFit(dialog, ids);
              const box = (await canvas.boundingBox())!;
              // Even a 7×3 canvas can report non-empty node bounds.
              expect(box.width).toBeGreaterThanOrEqual(240);
              expect(box.height).toBeGreaterThanOrEqual(96);
              if (size > 100) await checkPanHint(dialog);
              if (width === 390) {
                await expect(dialog.locator('[data-pan-hint]')).toBeVisible();
                await checkPanHint(dialog);
              }
              if (size === 100) {
                // Preserve the original low-window toolbar after shrinking text.
                await expect(dialog.locator('[data-pan-hint]')).toBeVisible();
                await expect(dialog.locator('[data-diagram-stage]')).toHaveCSS('padding-top', '8px');
              }
            });
          }
        });
      }
    }
  });
}
