import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PROJECT_DIAGRAMS } from '../../src/components/mdx/architecture/diagram-configs';
import { expectNodeInFrame } from './helpers/diagram';

const runtime = PROJECT_DIAGRAMS['hybrid-graphrag'].views[0].nodes;
const graph = '/projects/hybrid-graphrag-agent-platform';
const button = (root: Locator, name: string) => root.getByRole('button', { name, exact: true });
const node = (root: Locator, id: string) => root.locator(`[data-node-id="${id}"]`);
const themes = ['dark', 'light'] as const;

async function openPage(page: Page, theme: string, path = graph) {
  await page.addInitScript((value) => localStorage.setItem('theme', value), theme);
  await page.goto(path, { waitUntil: 'networkidle' });
  await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`));
  return page.locator('figure').first();
}

async function locateBedrock(root: Locator) {
  await button(root, 'Steps').click();
  const row = root.getByRole('listitem').filter({ hasText: 'AWS Bedrock' });
  await row.getByRole('button', { name: /^Locate\b/ }).click();
  await expectNodeInFrame(root, 'bedrock');
  await expect(node(root, 'bedrock')).toBeFocused();
  await expect(node(root, 'bedrock')).toHaveAccessibleName('AWS Bedrock Claude Inference');
}

async function audit(page: Page, state: string) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished)
    );
  });
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const issues = violations.flatMap((rule) =>
    rule.nodes.map((n) => ({
      id: rule.id,
      selector: n.target,
      html: n.html,
      reason: n.failureSummary,
    }))
  );
  const dir = process.env.DIAGRAM_EVIDENCE_DIR;
  if (dir || issues.length) {
    const dialog = page.getByRole('dialog');
    const root = (await dialog.count()) ? dialog : page.locator('figure').first();
    const controls = await root.getByRole('button').evaluateAll((buttons) =>
      buttons.map((b) => ({
        text: b.textContent?.trim(),
        name: b.getAttribute('aria-label') || b.textContent?.trim(),
      }))
    );
    const body = JSON.stringify(
      { state, issues, controls, accessibilityTree: await root.ariaSnapshot() },
      null,
      2
    );
    if (dir) {
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, state + '.json'), body);
    }
    if (issues.length) {
      await test.info().attach(state, { body, contentType: 'application/json' });
      const screenshot = await page.screenshot({
        path: dir ? join(dir, state + '.png') : undefined,
      });
      await test
        .info()
        .attach(state + ' screenshot', { body: screenshot, contentType: 'image/png' });
    }
  }
  expect.soft(issues, state).toEqual([]);
}

test.use({
  viewport: { width: 390, height: 844 },
  reducedMotion: 'reduce',
  trace: 'retain-on-failure',
});

for (const theme of themes) {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ]) {
    test(`axe after diagram interactions · ${theme} ${viewport.width}×${viewport.height}`, async ({
      page,
    }) => {
      test.setTimeout(90000);
      await page.setViewportSize(viewport);
      const fig = await openPage(page, theme);
      const modal = page.getByRole('dialog');
      const check = (state: string) => audit(page, `${theme}-${viewport.width}-${state}`);
      await button(fig, 'Expand diagram fullscreen').click();
      await expect(button(modal, 'Close fullscreen diagram')).toBeFocused();
      await check('fit');
      await locateBedrock(modal);
      await check('zoom');
      await button(modal, 'Reset zoom and pan').click();
      await expectNodeInFrame(modal, 'bedrock');
      await check('reset');
      await button(modal, 'Clear selected component').click();
      await expect(node(modal, 'bedrock')).toHaveAttribute('aria-pressed', 'false');
      await check('clear');
      await button(modal, 'Steps').click();
      await check('steps');
      await page.keyboard.press('Escape');
      await locateBedrock(fig);
      await check('inline');
    });
  }
}

async function expectKeyboardFocus(root: Locator, id: string, selected: boolean) {
  const target = node(root, id);
  await expect(target).toBeFocused();
  await expectNodeInFrame(root, id, selected);
  const style = await target.evaluate((el) => {
    const ring = el.querySelector<SVGRectElement>('[data-focus-ring]');
    const stage = el.closest('[data-diagram-stage]')!.getBoundingClientRect();
    const b = ring?.getBoundingClientRect();
    const css = ring && getComputedStyle(ring);
    const half = css ? parseFloat(css.strokeWidth) / 2 : 0;
    return {
      visible: el.matches(':focus-visible'),
      opacity: getComputedStyle(el).opacity,
      stroke:
        !!css &&
        css.stroke !== 'none' &&
        css.stroke !== 'transparent' &&
        css.strokeDasharray !== 'none' &&
        half >= 1 &&
        css.visibility === 'visible' &&
        css.opacity === '1',
      inside:
        !!b &&
        b.width > 0 &&
        b.height > 0 &&
        Math.min(
          b.left - stage.left,
          stage.right - b.right,
          b.top - stage.top,
          stage.bottom - b.bottom
        ) >= half,
    };
  });
  expect(style, id).toEqual({ visible: true, opacity: '1', stroke: true, inside: true });
}

for (const theme of themes) {
  for (const surface of ['inline', 'modal']) {
    test(`Tab and Shift+Tab preserve selection · ${theme} ${surface}`, async ({ page }) => {
      const fig = await openPage(page, theme);
      const trigger = button(fig, 'Expand diagram fullscreen');
      if (surface === 'modal') await trigger.click();
      const root = surface === 'modal' ? page.getByRole('dialog') : fig;
      await locateBedrock(root);
      for (const item of runtime.slice(0, -1).reverse()) {
        await page.keyboard.press('Shift+Tab');
        await expectKeyboardFocus(root, item.id, false);
        await expect(node(root, item.id)).toHaveAccessibleName(`${item.title} ${item.subtitle}`);
        await expect(node(root, 'bedrock')).toHaveAttribute('aria-pressed', 'true');
        await expect(root.getByText(runtime.at(-1)!.detail.summary, { exact: true })).toBeVisible();
        await expect(root.locator('[data-node-id][aria-pressed=true]')).toHaveCount(1);
      }
      await page.keyboard.press('Enter');
      await expectKeyboardFocus(root, 'portal', true);
      await expect(button(root, 'Focus on Portal & Canvas')).toHaveAttribute(
        'title',
        'Focus on Portal & Canvas'
      );
      await expect(node(root, 'bedrock')).toHaveAttribute('aria-pressed', 'false');
      await page.keyboard.press('Space');
      await expectKeyboardFocus(root, 'portal', false);
      await expect(root.locator('[data-node-id][aria-pressed=true]')).toHaveCount(0);
      await page.keyboard.press('Space');
      await expectKeyboardFocus(root, 'portal', true);
      for (const item of runtime.slice(1)) {
        await page.keyboard.press('Tab');
        await expectKeyboardFocus(root, item.id, false);
        await expect(node(root, 'portal')).toHaveAttribute('aria-pressed', 'true');
      }
      await page.keyboard.press('Tab');
      const prev = button(root, 'Previous component'),
        next = button(root, 'Next component');
      await expect(prev).toBeFocused();
      await page.keyboard.press('Enter');
      await expectNodeInFrame(root, 'bedrock');
      await expect(prev).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(next).toBeFocused();
      await page.keyboard.press('Space');
      await expectNodeInFrame(root, 'portal');
      await expect(next).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(button(root, 'Focus on Portal & Canvas')).toBeFocused();
      await page.keyboard.press('Enter');
      await expectKeyboardFocus(root, 'portal', true);
      if (surface === 'modal') {
        await page.keyboard.press('Escape');
        await expect(trigger).toBeFocused();
        await expectNodeInFrame(fig, 'portal');
      }
    });
  }
}

test('Clear retains keyboard focus and modal controls stay inside the active view', async ({
  page,
}) => {
  const fig = await openPage(page, 'dark');
  const trigger = button(fig, 'Expand diagram fullscreen');
  await trigger.click();
  const modal = page.getByRole('dialog');
  await expect(page.locator('#app-shell-root')).toHaveAttribute('inert', '');
  await expect(button(modal, 'Close fullscreen diagram')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(node(modal, 'portal')).toBeFocused();
  await expectKeyboardFocus(modal, 'portal', false);
  const tabs = modal.getByRole('tab');
  await tabs.first().focus();
  for (const [key, index] of [
    ['ArrowRight', 1],
    ['Home', 0],
    ['End', 1],
    ['ArrowRight', 0],
  ] as const) {
    await page.keyboard.press(key);
    await expect(tabs.nth(index)).toBeFocused();
    await expect(tabs.nth(index)).toHaveAttribute('aria-selected', 'true');
  }
  await locateBedrock(modal);
  await button(modal, 'Clear selected component').focus();
  await page.keyboard.press('Enter');
  const step = button(modal, 'Step through (8)');
  await expect(step).toBeFocused({ timeout: 1800 });
  await expect(node(modal, 'bedrock')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Tab');
  await expect(tabs.first()).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(step).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(page.locator('#app-shell-root')).not.toHaveAttribute('inert', '');
  await locateBedrock(fig);
  await button(fig, 'Clear selected component').focus();
  await page.keyboard.press('Space');
  await expect(button(fig, 'Step through (8)')).toBeFocused();
});

test('zoom, Focus and Locate names match visible controls including special characters', async ({
  page,
}) => {
  const fig = await openPage(page, 'light');
  await expect(button(fig, 'Reset diagram to 100%')).toHaveText('Reset');
  await locateBedrock(fig);
  await expect(button(fig, '120% — Reset diagram to 100%')).toHaveText('120%', { timeout: 1800 });
  await expect(button(fig, 'Focus on AWS Bedrock')).toHaveText('Focus');
  await button(fig, 'Expand diagram fullscreen').click();
  const modal = page.getByRole('dialog');
  await expect(button(modal, 'Fit diagram to frame')).toHaveText('Fit');
  await button(modal, 'Steps').click();
  for (const item of runtime)
    await expect(button(modal, 'Locate ' + item.title)).toHaveText('Locate');
  await button(modal, 'Locate Intent & Query Rewrite').click();
  await expectNodeInFrame(modal, 'intent');
  await expect(button(modal, 'Focus on Intent & Query Rewrite')).toHaveText('Focus');
  await expect(button(modal, '160% — Fit diagram to frame')).toHaveText('160%');
  await page.keyboard.press('+');
  await expect(button(modal, '185% — Fit diagram to frame')).toHaveText('185%');
  await page.keyboard.press('0');
  await expect(button(modal, 'Fit diagram to frame')).toHaveText('Fit');
});

async function expectPointerFocus(target: Locator) {
  await expect(target).toBeFocused();
  await expect(target.locator('[data-focus-ring]')).toBeHidden();
  // Chromium can paint a native outline on SVG even when :focus-visible is false.
  expect(await target.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none');
}

test.describe('Glasses pointer outline', () => {
  test.use({ viewport: { width: 1520, height: 950 } });

  for (const theme of themes) {
    test(`click, Tab and Shift+Tab at 95% · ${theme}`, async ({ page }) => {
      const fig = await openPage(page, theme, '/projects/glasses-ecommerce');
      await button(fig, 'Expand diagram fullscreen').click();
      const modal = page.getByRole('dialog');
      const promo = node(modal, 'commit');
      await button(modal, 'Zoom in diagram').click();
      await promo.hover();
      for (const zoom of ['110%', '95%']) {
        await page.mouse.wheel(0, 100);
        await expect(button(modal, `${zoom} — Fit diagram to frame`)).toHaveText(zoom);
      }
      await promo.click();
      await expectNodeInFrame(modal, 'commit');
      await expectPointerFocus(promo);
      await page.keyboard.press('Tab');
      await expectKeyboardFocus(modal, 'ghn-vnpay', false);
      await expect(promo).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('Shift+Tab');
      await expectKeyboardFocus(modal, 'commit', true);
      await page.keyboard.press('Escape');
      await expectNodeInFrame(fig, 'commit');
      const inlinePromo = node(fig, 'commit');
      await inlinePromo.click();
      await expect(inlinePromo).toHaveAttribute('aria-pressed', 'false');
      await expectPointerFocus(inlinePromo);
    });
  }
});

for (const preview of [false, true]) {
  test(`pointer focus does not move a node before click, keyboard preview=${preview}`, async ({
    page,
  }) => {
    const fig = await openPage(page, 'dark');
    await button(fig, 'Expand diagram fullscreen').click();
    const modal = page.getByRole('dialog');
    await locateBedrock(modal);
    if (preview) {
      for (let i = 1; i < runtime.length; i++) await page.keyboard.press('Shift+Tab');
      await expectKeyboardFocus(modal, 'portal', false);
    }
    const id = preview ? 'nginx' : 'neo4j';
    const target = node(modal, id);
    const b = (await target.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await expect(target).toBeFocused();
    await expect.poll(() => target.evaluate((el) => el.matches(':focus-visible'))).toBe(false);
    await target.evaluate(async (el) => {
      await new Promise(requestAnimationFrame);
      await Promise.allSettled(
        el
          .closest('[data-diagram-canvas]')!
          .getAnimations()
          .map((a) => a.finished)
      );
    });
    expect(await target.boundingBox()).toEqual(b);
    await page.mouse.up();
    await expectNodeInFrame(modal, id);
    await expectPointerFocus(target);
  });
}

test('stacked Study-Hub node has a readable name and ignores held Enter', async ({ page }) => {
  await page.goto('/projects/study-hub', { waitUntil: 'networkidle' });
  const fig = page.locator('figure').first();
  await button(fig, 'Steps').click();
  await button(fig, 'Locate SQL Server').click();
  await expectNodeInFrame(fig, 'sql');
  await page.keyboard.press('Shift+Tab');
  await expectKeyboardFocus(fig, 'interceptors', false);
  const stack = node(fig, 'interceptors');
  await expect(stack).toHaveAccessibleName(
    'Modify · Soft Delete Audit · JSON Snapshot SqlQuery · Slow SQL'
  );
  await expect(stack).toHaveAccessibleDescription(
    'EF Core Interceptors — Modify · Audit · Slow SQL'
  );
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expectKeyboardFocus(fig, 'interceptors', true);
  await expect(button(fig, 'Focus on EF Core Interceptors')).toHaveText('Focus');
  await audit(page, 'study-hub-interceptors');
});
