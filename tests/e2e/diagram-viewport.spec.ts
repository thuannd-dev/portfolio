import { expect, test, type Locator, type Page } from '@playwright/test';
import { PROJECT_DIAGRAMS } from '../../src/components/mdx/architecture/diagram-configs';
import { expectNodeInFrame as inFrame } from './helpers/diagram';

const portrait = { width: 390, height: 844 };
const landscape = { width: 844, height: 390 };
const graph = '/projects/hybrid-graphrag-agent-platform';
const button = (root: Locator, name: string) => root.getByRole('button', { name, exact: true });
const node = (root: Locator, id: string) => root.locator(`[data-node-id="${id}"]`);

async function locate(root: Locator, title: string) {
  await button(root, 'Steps').click();
  await button(root, `Locate ${title}`).click();
}

async function load(page: Page, path = graph) {
  await page.goto(path, { waitUntil: 'networkidle' });
  return page.locator('figure').first();
}

test.use({ viewport: portrait, trace: 'retain-on-failure' });

for (const [variant, config] of Object.entries(PROJECT_DIAGRAMS)) {
  for (const view of config.views) {
    test(`resize keeps inline selection in view: ${view.id}`, async ({ page }) => {
      const figure = await load(
        page,
        variant === 'hybrid-graphrag' ? graph : '/projects/' + variant
      );
      if (config.views.length > 1) await figure.getByRole('tab', { name: view.label }).click();
      for (const i of [0, Math.floor(view.nodes.length / 2), view.nodes.length - 1]) {
        const id = view.nodes[i].id;
        await locate(figure, view.nodes[i].title);
        await inFrame(figure, id);
        await expect(node(figure, id)).toBeFocused();
        await page.setViewportSize({ width: 390, height: 760 });
        await inFrame(figure, id);
        await page.setViewportSize(portrait);
        await inFrame(figure, id);
      }
      const last = view.nodes.at(-1)!.id;
      await page.setViewportSize(landscape);
      await inFrame(figure, last);
      await page.setViewportSize(portrait);
      await inFrame(figure, last);
    });
  }
}

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test.describe('touch ' + reducedMotion, () => {
    test.use({ hasTouch: true, isMobile: true, reducedMotion });
    test('orientation before and after modal Locate', async ({ page }) => {
      const figure = await load(page);
      await button(figure, 'Expand diagram fullscreen').click();
      const modal = page.getByRole('dialog');
      await locate(modal, 'AWS Bedrock');
      await inFrame(modal, 'bedrock');
      for (const size of [landscape, portrait, landscape]) {
        await page.setViewportSize(size);
        await inFrame(modal, 'bedrock');
        await locate(modal, 'AWS Bedrock');
        await inFrame(modal, 'bedrock');
      }
      await button(modal, 'Next component').click();
      await inFrame(modal, 'portal');
      await expect(button(modal, 'Next component')).toBeFocused();
    });
  });
}

test('restore latest selection and inline zoom on Escape, Close and backdrop', async ({ page }) => {
  const figure = await load(page);
  const trigger = button(figure, 'Expand diagram fullscreen');
  for (const method of ['escape', 'close', 'backdrop']) {
    await locate(figure, 'Portal & Canvas');
    await inFrame(figure, 'portal');
    await trigger.click();
    const modal = page.getByRole('dialog');
    await locate(modal, 'AWS Bedrock');
    await inFrame(modal, 'bedrock');
    if (method === 'escape') await page.keyboard.press('Escape');
    else if (method === 'close') await button(modal, 'Close fullscreen diagram').click();
    else await page.mouse.click(4, 4);
    await expect(trigger).toBeFocused();
    await inFrame(figure, 'bedrock');
    await expect(figure.getByText('Drag to pan')).toBeHidden();
    await expect(figure.getByText('120%', { exact: true })).toBeVisible();
  }
});

test('inline reset and Previous reveal the selection using native scroll', async ({ page }) => {
  const figure = await load(page);
  await locate(figure, 'AWS Bedrock');
  await inFrame(figure, 'bedrock');
  await button(figure, 'Reset zoom and pan').click();
  await inFrame(figure, 'bedrock');
  await button(figure, 'Previous component').click();
  await inFrame(figure, 'neo4j');
  await expect(button(figure, 'Previous component')).toBeFocused();
  await button(figure, 'Zoom out diagram').click();
  await button(figure, 'Zoom out diagram').click();
  await button(figure, 'Next component').click();
  await inFrame(figure, 'bedrock');
  await button(figure, 'Next component').click();
  await inFrame(figure, 'portal');
});

test('wide node fits on navigation from 240%', async ({ page }) => {
  const figure = await load(page);
  await locate(figure, 'Nginx');
  await inFrame(figure, 'nginx');
  for (let i = 0; i < 5; i++) await button(figure, 'Zoom in diagram').click();
  await expect(figure.getByText('240%', { exact: true })).toBeVisible();
  await button(figure, 'Next component').click();
  await inFrame(figure, 'intent');
  await expect(button(figure, 'Next component')).toBeFocused();
});

test('landscape open, switch views during Locate, confirm Steps selection and reopen', async ({
  page,
}) => {
  await page.setViewportSize(landscape);
  const figure = await load(page);
  const trigger = button(figure, 'Expand diagram fullscreen');
  const modal = page.getByRole('dialog');
  await trigger.click();
  await locate(modal, 'AWS Bedrock');
  await inFrame(modal, 'bedrock');
  await locate(modal, 'Portal & Canvas');
  await modal.getByRole('tab', { name: /Control Plane/ }).click();
  await expect(modal.locator('[data-node-id][aria-pressed=true]')).toHaveCount(0);
  await button(modal, 'Steps').click();
  await modal.locator('li').last().getByRole('button').first().click();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await inFrame(figure, 'neo4j-sync');
  await trigger.click();
  await inFrame(modal, 'neo4j-sync');
  await expect(button(modal, 'Fit diagram to frame')).toHaveText('Fit');
  await locate(modal, 'Admin Console');
  await page.keyboard.press('Escape');
  await trigger.click();
  await inFrame(modal, 'admin');
  await page.keyboard.press('Escape');
  await inFrame(figure, 'admin');
  await expect(trigger).toBeFocused();
  await button(figure, 'Zoom in diagram').click();
  await trigger.click();
  await modal.getByRole('tab', { name: /Runtime/ }).click();
  await page.keyboard.press('Escape');
  await expect(button(figure, 'Reset diagram to 100%')).toHaveText('Reset');
  await expect(figure.locator('[data-node-id][aria-pressed=true]')).toHaveCount(0);
});

test('Clear keeps native inline scroll and an unselected Steps mode survives close', async ({
  page,
}) => {
  const figure = await load(page);
  const trigger = button(figure, 'Expand diagram fullscreen');
  const modal = page.getByRole('dialog');
  const stage = figure.locator('[data-diagram-stage]');
  await stage.evaluate((el) => {
    el.scrollLeft = 145;
  });
  await trigger.click();
  await locate(modal, 'AWS Bedrock');
  await button(modal, 'Clear selected component').click();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(stage).toHaveJSProperty('scrollLeft', 145);
  await expect(figure.locator('[data-node-id][aria-pressed=true]')).toHaveCount(0);
  await button(figure, 'Steps').click();
  await trigger.click();
  await page.keyboard.press('Escape');
  await expect(button(figure, 'Steps')).toHaveAttribute('aria-pressed', 'true');
  await button(figure, 'Diagram').click();
  await expect(stage).toHaveJSProperty('scrollLeft', 145);
  await button(figure, 'Zoom in diagram').click();
  await button(figure, 'Steps').click();
  await figure.locator('li').last().getByRole('button').first().click();
  await button(figure, 'Diagram').click();
  await inFrame(figure, 'bedrock');
});

for (const touch of [true, false]) {
  test.describe(touch ? 'touch pan' : 'mouse pan', () => {
    test.use({ hasTouch: touch, isMobile: touch });
    test('160px manual drag at Fit and zoom survives resize until navigation', async ({ page }) => {
      const figure = await load(page);
      await button(figure, 'Expand diagram fullscreen').click();
      const modal = page.getByRole('dialog');
      await locate(modal, 'AWS Bedrock');
      const canvas = modal.locator('[data-diagram-canvas]');
      const panX = () => canvas.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);
      for (const fit of [false, true]) {
        if (fit) await button(modal, '160% — Fit diagram to frame').click();
        await inFrame(modal, 'bedrock');
        const initial = await panX();
        const rect = (await modal.locator('[data-diagram-stage]').boundingBox())!;
        const x = Math.round(rect.x + 28),
          y = Math.round(rect.y + 18);
        if (touch) {
          const session = await page.context().newCDPSession(page);
          await session.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [{ x, y }],
          });
          for (let i = 1; i <= 8; i++)
            await session.send('Input.dispatchTouchEvent', {
              type: 'touchMove',
              touchPoints: [{ x: x + i * 20, y }],
            });
          await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          await session.detach();
        } else {
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.mouse.move(x + 160, y, { steps: 8 });
          await page.mouse.up();
        }
        await expect.poll(panX).toBeCloseTo(initial + 160, 0);
        await page.setViewportSize(fit ? portrait : { width: 390, height: 760 });
        await expect(button(modal, 'Focus on AWS Bedrock')).toBeVisible();
        await expect(node(modal, 'bedrock')).toHaveAttribute('aria-pressed', 'true');
        await canvas.evaluate(async (el) => {
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
          await Promise.allSettled(el.getAnimations().map((a) => a.finished));
        });
        expect(await panX()).toBeCloseTo(initial + 160, 0);
      }
      await button(modal, 'Next component').click();
      await inFrame(modal, 'portal');
    });
  });
}

test('Tab reveals a focused node without selecting it or borrowing the other zoom', async ({
  page,
}) => {
  const figure = await load(page);
  await locate(figure, 'AWS Bedrock');
  await inFrame(figure, 'bedrock');
  for (const id of ['neo4j', 'qdrant']) {
    await page.keyboard.press('Shift+Tab');
    await expect(node(figure, id)).toBeFocused();
    await inFrame(figure, id, false);
    await expect(node(figure, 'bedrock')).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(figure.getByText('120%', { exact: true })).toBeVisible();
});
