import { expect, test, type APIResponse, type Locator } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import sharp from 'sharp';
import { expectNodeInFrame } from './helpers/diagram';
import { preview, watchDevice } from './helpers/project-preview';
import { measureGraphRagScreen, measureReactivitiesScreen, projectLaptopEnvelope } from './helpers/device-screen-projection';

function relLuminance(r: number, g: number, b: number) {
  const lin = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrastRatio(l1: number, l2: number) {
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

async function measureButtonIconContrast(button: Locator) {
  const shot = await button.screenshot({ animations: 'disabled' });
  const { data, info } = await sharp(shot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const ring: number[] = [];
  const center: number[] = [];
  for (let y = 5; y < h - 5; y++) {
    for (let x = 5; x < w - 5; x++) {
      const i = (y * w + x) * info.channels;
      const lum = relLuminance(data[i], data[i + 1], data[i + 2]);
      const inCenter =
        x >= Math.floor(w * 0.25) &&
        x <= Math.ceil(w * 0.75) &&
        y >= Math.floor(h * 0.32) &&
        y <= Math.ceil(h * 0.68);
      if (inCenter) center.push(lum);
      else ring.push(lum);
    }
  }
  ring.sort((a, b) => a - b);
  const bgLum = ring[Math.floor(ring.length / 2)];
  center.sort((a, b) => Math.abs(b - bgLum) - Math.abs(a - bgLum));
  const strokeLum = center[Math.min(4, center.length - 1)];
  return contrastRatio(bgLum, strokeLum);
}

function header(response: APIResponse, name: string) {
  const values = response.headersArray().filter((h) => h.name.toLowerCase() === name);
  expect(values, response.url() + ' ' + name).toHaveLength(1);
  return values[0].value;
}

const diagramButton = (root: Locator, name: string) => root.getByRole('button', { name, exact: true });

test.describe('7C.1 — Pre-hydration Diagram & Sidebar readiness', () => {
  test('Diagram keeps pre-hydration horizontal scroll across hydration, Clear, Steps, resize and Reset', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });

    let releaseJs!: () => void;
    const jsGate = new Promise<void>((resolve) => {
      releaseJs = resolve;
    });
    await page.route('**/_next/static/**/*.js', async (route) => {
      await jsGate;
      await route.continue();
    });

    try {
      await page.goto('/projects/hybrid-graphrag-agent-platform', { waitUntil: 'commit' });
      const figure = page.locator('figure').first();
      const stage = figure.locator('[data-diagram-stage]');
      await expect(stage).toBeVisible();
      await stage.evaluate((el) => {
        el.scrollLeft = 145;
      });
      await expect(stage).toHaveJSProperty('scrollLeft', 145);
    } finally {
      releaseJs();
    }

    await expect(page.locator('aside[data-sidebar-ready="true"]')).toHaveCount(1);
    const figure = page.locator('figure').first();
    const stage = figure.locator('[data-diagram-stage]');
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    );
    await expect(stage).toHaveJSProperty('scrollLeft', 145);

    const trigger = diagramButton(figure, 'Expand diagram fullscreen');
    const modal = page.getByRole('dialog');
    await trigger.click();
    await diagramButton(modal, 'Steps').click();
    await diagramButton(modal, 'Locate AWS Bedrock').click();
    await diagramButton(modal, 'Clear selected component').click();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await expect(stage).toHaveJSProperty('scrollLeft', 145);

    await diagramButton(figure, 'Steps').click();
    await diagramButton(figure, 'Diagram').click();
    await expect(stage).toHaveJSProperty('scrollLeft', 145);

    // Portrait height resize and landscape -> portrait round-trip (including fullscreen in landscape)
    // preserve saved scrollLeft = 145 until an explicit Reset returns it to 0.
    await page.setViewportSize({ width: 390, height: 760 });
    await expect(stage).toHaveJSProperty('scrollLeft', 145);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(stage).toHaveJSProperty('scrollLeft', 0);
    await trigger.click();
    await expect(modal).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(stage).toHaveJSProperty('scrollLeft', 145);
    await diagramButton(figure, 'Reset diagram to 100%').click();
    await expect(stage).toHaveJSProperty('scrollLeft', 0);
  });

  test('Diagram preserves native scroll across manual zoom, multi-step resize, fullscreen and selection', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const waitFrames = () =>
      page.evaluate(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      );

    // 1. Zoom In (125%) -> Zoom Out (100%) -> scroll 145 -> rotate -> preserves 145 -> Reset -> 0
    await page.goto('/projects/hybrid-graphrag-agent-platform', { waitUntil: 'networkidle' });
    const figure = page.locator('figure').first();
    const stage = figure.locator('[data-diagram-stage]');
    await diagramButton(figure, 'Zoom in diagram').click();
    await diagramButton(figure, 'Zoom out diagram').click();
    await stage.evaluate((el) => {
      el.scrollLeft = 145;
    });
    await waitFrames();
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(stage).toHaveJSProperty('scrollLeft', 0);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(stage).toHaveJSProperty('scrollLeft', 145);
    await diagramButton(figure, 'Reset diagram to 100%').click();
    await expect(stage).toHaveJSProperty('scrollLeft', 0);

    // 2. Zoom Out (75%) -> scroll 145 -> rotate -> preserves 145
    await diagramButton(figure, 'Zoom out diagram').click();
    await stage.evaluate((el) => {
      el.scrollLeft = 145;
    });
    await waitFrames();
    await page.setViewportSize({ width: 844, height: 390 });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(stage).toHaveJSProperty('scrollLeft', 145);
    await diagramButton(figure, '75% — Reset diagram to 100%').click();
    await expect(stage).toHaveJSProperty('scrollLeft', 0);

    // 3. Multi-step smooth resize (390 -> 510 -> 570 -> 620 -> 660 -> 700 -> 844 -> 390) preserves 145
    await stage.evaluate((el) => {
      el.scrollLeft = 145;
    });
    await waitFrames();
    for (const width of [510, 570, 620, 660, 700, 844, 390]) {
      await page.setViewportSize({ width, height: width === 844 ? 390 : 844 });
      await waitFrames();
    }
    await expect(stage).toHaveJSProperty('scrollLeft', 145);

    // 4. Intermediate resize -> open fullscreen -> Escape -> return to 390 preserves 145
    await page.setViewportSize({ width: 600, height: 844 });
    await waitFrames();
    await diagramButton(figure, 'Expand diagram fullscreen').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(stage).toHaveJSProperty('scrollLeft', 145);

    // 5. Intermediate resize -> explicit user scroll to 0 -> return to 390 stays 0
    await page.setViewportSize({ width: 600, height: 844 });
    await waitFrames();
    await stage.evaluate((el) => {
      el.scrollLeft = 0;
    });
    await waitFrames();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(stage).toHaveJSProperty('scrollLeft', 0);

    // 6. Selected right-edge node remains in view across multi-step resize
    await diagramButton(figure, 'Steps').click();
    await diagramButton(figure, 'Locate AWS Bedrock').click();
    await expectNodeInFrame(figure, 'bedrock');
    for (const width of [600, 844, 390]) {
      await page.setViewportSize({ width, height: width === 844 ? 390 : 844 });
      await expectNodeInFrame(figure, 'bedrock');
    }
  });

  test('Sidebar pre-hydration pointer click never steals focus and hydrated Shift+Tab works', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await page.emulateMedia({ reducedMotion: 'reduce' });

    let releaseJs!: () => void;
    const jsGate = new Promise<void>((resolve) => {
      releaseJs = resolve;
    });
    await page.route('**/_next/static/**/*.js', async (route) => {
      await jsGate;
      await route.continue();
    });

    try {
      await page.goto('/', { waitUntil: 'commit' });
      const projectsLink = page.locator('aside nav a[href="/#projects"]');
      await expect(projectsLink).toBeVisible();
      await projectsLink.click();
      await expect(page).toHaveURL(/\/#projects$/);
    } finally {
      releaseJs();
    }

    await expect(page.locator('aside[data-sidebar-ready="true"]')).toHaveCount(1);
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    );
    await expect(page.locator('#projects-heading')).not.toBeFocused();

    // Post-hydration keyboard activation transfers focus cleanly and Shift+Tab returns to Highlights.
    const projectsLink = page.locator('aside nav a[href="/#projects"]');
    await projectsLink.focus();
    await page.keyboard.press('Enter');
    const heading = page.locator('#projects-heading');
    await expect(heading).toBeFocused();
    await expect(heading).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator('a[href="#highlights"]')).toBeFocused();
  });
});

test.describe('7C.2 & Phase 8 — 3D lifecycle, 3-card scheduling, zero-CLS, shadow GPU cleanup, and /models headers', () => {
  test('concurrent laptop previews deduplicate macbook-pro.glb to one network fetch', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 2400 });
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // Isolate Glasses (abort its screen fetch so it yields its pool slot) to verify
    // both laptops concurrently loading macbook-pro.glb deduplicate to one request.
    await page.route('**/images/devices/glasses-lenses.webp', (route) => route.fulfill({ status: 404 }));

    let requests = 0;
    let releaseGlb!: () => void;
    const glbGate = new Promise<void>((resolve) => {
      releaseGlb = resolve;
    });
    await page.route('**/models/portfolio/macbook-pro.glb', async (route) => {
      requests += 1;
      await glbGate;
      await route.continue();
    });

    const graph = preview(page, 'hybrid-graphrag-agent-platform');
    const reactivities = preview(page, 'reactivities');

    try {
      await page.goto('/#projects', { waitUntil: 'domcontentloaded' });
      await expect(graph.stage).toHaveAttribute('data-preview-state', 'loading', { timeout: 10000 });
      await expect(reactivities.stage).toHaveAttribute('data-preview-state', 'loading', { timeout: 10000 });
      expect(requests).toBe(1);
    } finally {
      releaseGlb();
    }

    await graph.ready();
    await reactivities.ready();
    expect(requests).toBe(1);
    expect(errors).toEqual([]);

    // Confirm both laptops still display their own distinct projected screen UIs.
    await expect
      .poll(
        async () => ({
          feed: await measureReactivitiesScreen(reactivities.stage.locator('canvas')),
          graph: await measureGraphRagScreen(graph.stage.locator('canvas')),
        }),
        { timeout: 10000 }
      )
      .toEqual({
        feed: { banner: true, feed: true, calendar: true },
        graph: { bright: true, menu: true, send: true },
      });
  });

  test('three simultaneously eligible 3D cards cap contexts at 2, keep visible fallback on the 3rd card, and promote it on scroll', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 2600 });
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
    const probe = await watchDevice(page, '#projects');

    await page.goto('/#projects', { waitUntil: 'networkidle' });
    const graph = preview(page, 'hybrid-graphrag-agent-platform');
    const phones = preview(page, 'glasses-ecommerce');
    const reactivities = preview(page, 'reactivities');

    await expect.poll(async () => (await probe()).alive, { timeout: 10000 }).toBe(2);
    await expect(page.locator('#projects canvas')).toHaveCount(2);

    // Every visible card must show either an active 3D canvas or a visible opacity-1 fallback image (0 blank voids).
    for (const card of [graph, phones, reactivities]) {
      const visibleState = await card.stage.evaluate((el) => {
        const state = el.getAttribute('data-preview-state');
        const hasCanvas = !!el.querySelector('canvas');
        const img = el.querySelector('img');
        const poster = el.querySelector<HTMLElement>(':scope > div:has(img)');
        const posterOpacity = poster ? parseFloat(getComputedStyle(poster).opacity) : 0;
        return { state, hasCanvas, posterOpacity, imgReady: Boolean(img && img.naturalWidth > 0) };
      });
      if (visibleState.state === 'ready') {
        expect(visibleState.hasCanvas).toBe(true);
      } else {
        expect(visibleState.state).toBe('poster');
        expect(visibleState.posterOpacity).toBe(1);
        expect(visibleState.imgReady).toBe(true);
      }
    }

    // Narrow to a standard mobile height and scroll to Reactivities -> promoted to live 3D within pool cap <= 2.
    await page.setViewportSize({ width: 390, height: 844 });
    await reactivities.center();
    await reactivities.ready();
    expect((await probe()).alive).toBeLessThanOrEqual(2);
  });

  test('Glasses enforces synchronized 312px CSS/JS threshold with zero vertical canvas overflow across viewports and font scales', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
    const pair = preview(page, 'glasses-ecommerce');
    const inspectStage = (stage: Locator) =>
      stage.evaluate((el) => {
        const art = el.closest('article')!;
        const details = art.children[1] as HTMLElement;
        const canvas = el.querySelector('canvas');
        const sr = el.getBoundingClientRect();
        const dr = details.getBoundingClientRect();
        const cr = canvas ? canvas.getBoundingClientRect() : null;
        return {
          width: sr.width,
          height: sr.height,
          state: el.getAttribute('data-preview-state'),
          aspectRatio: getComputedStyle(el).aspectRatio,
          stacked: dr.top >= sr.bottom - 2,
          canvasTop: cr ? cr.top : null,
          canvasBottom: cr ? cr.bottom : null,
          stageTop: sr.top,
          stageBottom: sr.bottom,
          detailsTop: dr.top,
        };
      });

    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/', { waitUntil: 'networkidle' });
    await pair.center();
    await pair.poster();
    const narrow = await inspectStage(pair.stage);
    expect(narrow.width).toBeLessThan(312);
    expect(narrow.aspectRatio).toBe('auto');

    for (const [width, height, scheme] of [
      [360, 844, 'light'],
      [390, 844, 'dark'],
      [520, 844, 'light'],
      [1024, 768, 'light'],
      [1024, 768, 'dark'],
    ] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height });
      await pair.center();
      await pair.ready();
      const geom = await inspectStage(pair.stage);
      expect(geom.width, `${width}x${height} ${scheme}`).toBeGreaterThanOrEqual(312);
      expect(geom.aspectRatio, `${width}x${height} ${scheme}`).toBe(width >= 1024 ? '7 / 9' : '4 / 5');
      expect(geom.canvasTop!).toBeGreaterThanOrEqual(geom.stageTop - 1);
      expect(geom.canvasBottom!).toBeLessThanOrEqual(geom.stageBottom + 1);
      if (geom.stacked) expect(geom.canvasBottom!).toBeLessThanOrEqual(geom.detailsTop);
    }

    // Font scaling 100 -> 125 -> 150 -> 200 -> 100% at 390px and 1024px keeps CSS/JS in sync,
    // zero vertical canvas overflow, and reuses cached bytes (0 extra downloads).
    const glassesAssetRequests: string[] = [];
    page.on('request', (req) => {
      const p = new URL(req.url()).pathname;
      if (p.includes('iphone-11.glb') || p.includes('/images/devices/')) glassesAssetRequests.push(p);
    });
    for (const [width, height] of [[390, 844], [1024, 768]] as const) {
      await page.setViewportSize({ width, height });
      await pair.center();
      await pair.ready();
      for (const size of [100, 125, 150, 200, 100]) {
        await page.evaluate((s) => {
          document.documentElement.style.fontSize = `${s}%`;
        }, size);
        await pair.center();
        const beforeState = await inspectStage(pair.stage);
        if (beforeState.width >= 312) await pair.ready();
        else await pair.poster();
        const geom = await inspectStage(pair.stage);
        if (geom.width >= 312) {
          const expectedRatio = width >= 1024 && size === 100 ? '7 / 9' : '4 / 5';
          expect(geom.aspectRatio, `phones ${width}@${size}% aspectRatio`).toBe(expectedRatio);
          expect(geom.canvasTop!, `phones ${width}@${size}% top`).toBeGreaterThanOrEqual(geom.stageTop - 1);
          expect(geom.canvasBottom!, `phones ${width}@${size}% bottom`).toBeLessThanOrEqual(
            geom.stageBottom + 1
          );
          if (geom.stacked) {
            expect(geom.canvasBottom!, `phones ${width}@${size}% clears details`).toBeLessThanOrEqual(
              geom.detailsTop
            );
          }
        } else {
          expect(geom.aspectRatio, `phones ${width}@${size}% poster aspectRatio`).toBe('auto');
          expect(geom.canvasBottom).toBeNull();
        }
      }
      await pair.ready();
    }
    expect(glassesAssetRequests).toEqual([]);
  });

  test('Laptops enforce synchronized 312px CSS/JS threshold with zero vertical canvas overflow across font scales', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
    await page.goto('/', { waitUntil: 'networkidle' });
    const inspectStage = (stage: Locator) =>
      stage.evaluate((el) => {
        const art = el.closest('article')!;
        const details = art.children[1] as HTMLElement;
        const canvas = el.querySelector('canvas');
        const sr = el.getBoundingClientRect();
        const dr = details.getBoundingClientRect();
        const cr = canvas ? canvas.getBoundingClientRect() : null;
        return {
          width: sr.width,
          aspectRatio: getComputedStyle(el).aspectRatio,
          stacked: dr.top >= sr.bottom - 2,
          canvasTop: cr ? cr.top : null,
          canvasBottom: cr ? cr.bottom : null,
          stageTop: sr.top,
          stageBottom: sr.bottom,
          detailsTop: dr.top,
        };
      });

    for (const slug of ['hybrid-graphrag-agent-platform', 'reactivities'] as const) {
      const card = preview(page, slug);
      for (const [width, height] of [[390, 844], [1024, 768]] as const) {
        await page.setViewportSize({ width, height });
        await card.center();
        await card.ready();
        for (const size of [100, 125, 150, 200, 100]) {
          await page.evaluate((s) => {
            document.documentElement.style.fontSize = `${s}%`;
          }, size);
          await card.center();
          const beforeState = await inspectStage(card.stage);
          if (beforeState.width >= 312) await card.ready();
          else await card.poster();
          const geom = await inspectStage(card.stage);
          if (geom.width >= 312) {
            expect(geom.aspectRatio, `${slug} ${width}@${size}%`).toBe('12 / 10');
            expect(geom.canvasTop!, `${slug} ${width}@${size}% top`).toBeGreaterThanOrEqual(geom.stageTop - 1);
            expect(geom.canvasBottom!, `${slug} ${width}@${size}% bottom`).toBeLessThanOrEqual(
              geom.stageBottom + 1
            );
            if (geom.stacked) {
              expect(geom.canvasBottom!, `${slug} ${width}@${size}% clears details`).toBeLessThanOrEqual(
                geom.detailsTop
              );
            }
          } else {
            expect(geom.aspectRatio, `${slug} ${width}@${size}% poster`).toBe('auto');
            expect(geom.canvasBottom).toBeNull();
          }
        }
        await card.ready();
      }
    }
  });

  test('Phase 8 keeps zero vertical canvas overflow on fresh font-scale loads (125%, 150%, 200%) at DPR 2 and desktop-to-mobile resize', async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      reducedMotion: 'no-preference',
      colorScheme: 'light',
    });
    try {
      for (const scale of [125, 150, 200] as const) {
        const page = await context.newPage();
        await page.addInitScript((s) => {
          const apply = () => {
            if (document.documentElement) document.documentElement.style.fontSize = `${s}%`;
          };
          apply();
          document.addEventListener('DOMContentLoaded', apply);
        }, scale);
        await page.goto('/', { waitUntil: 'networkidle' });
        for (const [slug, expectedRatio] of [
          ['glasses-ecommerce', '4 / 5'],
          ['hybrid-graphrag-agent-platform', '12 / 10'],
        ] as const) {
          const card = preview(page, slug);
          await card.center();
          const width = await card.stage.evaluate((el) => el.getBoundingClientRect().width);
          if (width >= 312) await card.ready();
          else await card.poster();
          const geom = await card.stage.evaluate((el) => {
            const details = el.closest('article')!.children[1] as HTMLElement;
            const sr = el.getBoundingClientRect();
            const dr = details.getBoundingClientRect();
            const canvas = el.querySelector('canvas');
            const cr = canvas ? canvas.getBoundingClientRect() : null;
            return {
              aspectRatio: getComputedStyle(el).aspectRatio,
              stageTop: sr.top,
              stageBottom: sr.bottom,
              detailsTop: dr.top,
              canvasTop: cr ? cr.top : null,
              canvasBottom: cr ? cr.bottom : null,
            };
          });
          if (width >= 312) {
            expect(geom.aspectRatio, `fresh ${slug}@${scale}%`).toBe(expectedRatio);
            expect(geom.canvasTop!).toBeGreaterThanOrEqual(geom.stageTop - 1);
            expect(geom.canvasBottom!).toBeLessThanOrEqual(geom.stageBottom + 1);
            expect(geom.canvasBottom!).toBeLessThanOrEqual(geom.detailsTop);
          } else {
            expect(geom.aspectRatio, `fresh ${slug}@${scale}% poster`).toBe('auto');
            expect(geom.canvasBottom).toBeNull();
          }
        }
        await page.close();
      }
    } finally {
      await context.close();
    }
  });

  test('Phase 8 keeps zero vertical canvas drift on desktop-to-mobile resize at DPR 2', async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 1366, height: 840 },
      deviceScaleFactor: 2,
      reducedMotion: 'no-preference',
      colorScheme: 'light',
    });
    try {
      const resizePage = await context.newPage();
      await resizePage.goto('/', { waitUntil: 'networkidle' });
      const phones = preview(resizePage, 'glasses-ecommerce');
      await phones.center();
      await phones.ready();
      await resizePage.setViewportSize({ width: 390, height: 844 });
      await phones.center();
      await phones.ready();
      const afterResize = await phones.stage.evaluate((el) => {
        const sr = el.getBoundingClientRect();
        const cr = el.querySelector('canvas')!.getBoundingClientRect();
        const dr = el.closest('article')!.children[1].getBoundingClientRect();
        return { stageBottom: sr.bottom, canvasBottom: cr.bottom, detailsTop: dr.top };
      });
      expect(afterResize.canvasBottom).toBeLessThanOrEqual(afterResize.stageBottom + 1);
      expect(afterResize.canvasBottom).toBeLessThanOrEqual(afterResize.detailsTop);
      await resizePage.close();
    } finally {
      await context.close();
    }
  });

  test('Phase 8 keeps SSR poster visible during slow 3D loading and runs zero idle loader animations', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });

    let releaseGlb!: () => void;
    const glbGate = new Promise<void>((resolve) => {
      releaseGlb = resolve;
    });
    await page.route('**/models/portfolio/iphone-11.glb', async (route) => {
      await glbGate;
      await route.continue().catch(() => {});
    });

    const phones = preview(page, 'glasses-ecommerce');
    const countLoaderAnims = () =>
      page.evaluate(() =>
        document
          .getAnimations()
          .filter(
            (a) =>
              a.playState === 'running' &&
              a.effect instanceof KeyframeEffect &&
              a.effect.target instanceof Element &&
              a.effect.target.className.toString().includes('loaderDot')
          ).length
      );

    try {
      await page.goto('/', { waitUntil: 'networkidle' });
      // Before scrolling to any 3D card: zero idle loaderDot animations anywhere.
      expect(await countLoaderAnims()).toBe(0);

      await phones.center();
      await expect(phones.stage).toHaveAttribute('data-preview-state', 'loading', { timeout: 10000 });

      // SSR poster must stay fully opaque and visible throughout slow loading.
      const loadingState = await phones.stage.evaluate((el) => {
        const poster = el.querySelector<HTMLElement>(':scope > div:has(img)')!;
        const img = el.querySelector('img')!;
        return {
          posterOpacity: parseFloat(getComputedStyle(poster).opacity),
          imgNaturalWidth: img.naturalWidth,
        };
      });
      expect(loadingState.posterOpacity).toBe(1);
      expect(loadingState.imgNaturalWidth).toBeGreaterThan(0);

      // Past the 450ms delay, only the active loading card animates its 3 loader dots.
      await expect
        .poll(
          () =>
            phones.stage.evaluate((el) => {
              const loader = el.querySelector<HTMLElement>('[class*="loader"]')!;
              return parseFloat(getComputedStyle(loader).opacity);
            }),
          { timeout: 3000 }
        )
        .toBeGreaterThan(0.5);
      expect(await countLoaderAnims()).toBe(3);
      await expect(phones.stage.locator(':scope > [class*="loader"]')).toHaveCSS('transition-delay', '0.45s');
    } finally {
      releaseGlb();
    }

    // Once WebGL renders frame 1, poster crossfades out and ALL loader animations stop (0 running).
    await phones.ready();
    const loader = phones.stage.locator(':scope > [class*="loader"]');
    await expect(loader).toHaveCSS('transition-delay', '0s');
    await expect(loader).toHaveCSS('opacity', '0');
    await expect
      .poll(
        () =>
          phones.stage.evaluate((el) => ({
            posterOpacity: parseFloat(getComputedStyle(el.querySelector<HTMLElement>(':scope > div:has(img)')!).opacity),
            deviceOpacity: parseFloat(getComputedStyle(el.querySelector<HTMLElement>('[class*="device"]')!).opacity),
          })),
        { timeout: 3000 }
      )
      .toEqual({ posterOpacity: 0, deviceOpacity: 1 });
    expect(await countLoaderAnims()).toBe(0);

    // Check desktop backdrop Option A geometry (01/03 600x500, 02 portrait 460x590, 04 no occluded numeral).
    await page.setViewportSize({ width: 1366, height: 840 });
    const backdrops = await page.evaluate(() =>
      ['hybrid-graphrag-agent-platform', 'glasses-ecommerce', 'reactivities', 'study-hub'].map((slug) => {
        const art = document.querySelector(`#projects article[data-project-slug="${slug}"]`)!;
        const svg = art.querySelector('svg[class*="backdropSvg"]')!;
        const text = svg.querySelector('text');
        return {
          slug,
          viewBox: svg.getAttribute('viewBox'),
          numeral: text ? text.textContent?.trim() : null,
        };
      })
    );
    expect(backdrops).toEqual([
      { slug: 'hybrid-graphrag-agent-platform', viewBox: '0 0 600 500', numeral: '01' },
      { slug: 'glasses-ecommerce', viewBox: '0 0 460 590', numeral: '02' },
      { slug: 'reactivities', viewBox: '0 0 600 500', numeral: '03' },
      { slug: 'study-hub', viewBox: '0 0 600 360', numeral: null },
    ]);
  });

  test('Phase 8 SSR-reserved geometry produces zero preview layout shift across hydration, reload, BFCache, context loss, and 404', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });

    await page.addInitScript(() => {
      const shifts: number[] = [];
      (window as unknown as { __previewShifts?: number[] }).__previewShifts = shifts;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const ls = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean };
          if (!ls.hadRecentInput && typeof ls.value === 'number') shifts.push(ls.value);
        }
      }).observe({ type: 'layout-shift', buffered: true });
    });

    const measureStages = () =>
      page.evaluate(() =>
        ['hybrid-graphrag-agent-platform', 'glasses-ecommerce', 'reactivities'].map((slug) => {
          const art = document.querySelector<HTMLElement>(`#projects article[data-project-slug="${slug}"]`)!;
          const el = art.querySelector<HTMLElement>('[data-preview-state]')!;
          const details = art.children[1] as HTMLElement;
          const sr = el.getBoundingClientRect();
          const dr = details.getBoundingClientRect();
          const canvas = el.querySelector('canvas');
          const cr = canvas ? canvas.getBoundingClientRect() : null;
          return {
            slug,
            w: Math.round(sr.width),
            h: Math.round(sr.height),
            detailsGap: Math.round(dr.top - sr.bottom),
            canvasFits: cr ? cr.bottom <= sr.bottom + 1 && cr.top >= sr.top - 1 : true,
          };
        })
      );
    const readCls = () =>
      page.evaluate(() =>
        ((window as unknown as { __previewShifts?: number[] }).__previewShifts ?? []).reduce((a, b) => a + b, 0)
      );

    // 1. Pre-hydration -> hydration -> 3D mount
    let releaseJs!: () => void;
    const jsGate = new Promise<void>((resolve) => {
      releaseJs = resolve;
    });
    const jsHandler = async (route: import('@playwright/test').Route) => {
      await jsGate;
      await route.continue().catch(() => {});
    };
    await page.route('**/_next/static/**/*.js', jsHandler);

    let preHydration!: Awaited<ReturnType<typeof measureStages>>;
    let clsBeforeRelease = 0;
    try {
      await page.goto('/#projects', { waitUntil: 'commit' });
      await page
        .locator('#projects [data-project-slug="glasses-ecommerce"] [data-preview-state]')
        .waitFor({ state: 'attached' });
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      );
      preHydration = await measureStages();
      expect(preHydration[1].h).toBeGreaterThanOrEqual(420);
      clsBeforeRelease = await readCls();
    } finally {
      releaseJs();
      await page.unroute('**/_next/static/**/*.js', jsHandler);
    }

    await page.waitForLoadState('networkidle');
    const phones = preview(page, 'glasses-ecommerce');
    await phones.center();
    await phones.ready();
    expect(await measureStages()).toEqual(preHydration);
    expect(await readCls() - clsBeforeRelease).toBe(0);

    // 2. Reload -> zero stage/details geometry change and 0 CLS after fonts settle
    await page.reload({ waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const clsAfterReloadFonts = await readCls();
    await phones.center();
    await phones.ready();
    expect(await measureStages()).toEqual(preHydration);
    expect(await readCls() - clsAfterReloadFonts).toBe(0);

    // 3. BFCache (persisted pagehide/pageshow + real route round-trip) -> zero geometry change & 0 CLS
    const clsBeforeBfcache = await readCls();
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
    await phones.poster();
    expect(await measureStages()).toEqual(preHydration);
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await phones.ready();
    expect(await measureStages()).toEqual(preHydration);
    expect(await readCls() - clsBeforeBfcache).toBe(0);

    await page.goto('/uses', { waitUntil: 'networkidle' });
    await page.goBack({ waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const clsAfterBack = await readCls();
    await phones.center();
    await phones.ready();
    expect(await measureStages()).toEqual(preHydration);
    expect(await readCls() - clsAfterBack).toBe(0);

    // 4. WebGL context loss -> restores visible poster without shifting stage or details
    const clsBeforeLoss = await readCls();
    await phones.stage.locator('canvas').evaluate((c: HTMLCanvasElement) => {
      c.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext();
    });
    await expect(phones.stage).toHaveAttribute('data-preview-state', 'failed');
    await expect
      .poll(() =>
        phones.stage.evaluate((el) =>
          parseFloat(getComputedStyle(el.querySelector<HTMLElement>(':scope > div:has(img)')!).opacity)
        )
      )
      .toBe(1);
    expect(await measureStages()).toEqual(preHydration);
    expect(await readCls() - clsBeforeLoss).toBe(0);

    // 5. Fresh HTTP 404 on model asset -> keeps identical stage/details geometry, visible poster, and 0 CLS
    let fourOhFourHits = 0;
    await page.route('**/models/portfolio/iphone-11.glb', (route) => {
      fourOhFourHits += 1;
      return route.fulfill({ status: 404 });
    });
    await page.goto('about:blank');
    await page.goto('/#projects', { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const clsBefore404 = await readCls();
    await phones.center();
    await expect(phones.stage).toHaveAttribute('data-preview-state', 'failed');
    expect(fourOhFourHits).toBe(1);
    const poster404Opacity = await phones.stage.evaluate((el) =>
      parseFloat(getComputedStyle(el.querySelector<HTMLElement>(':scope > div:has(img)')!).opacity)
    );
    expect(poster404Opacity).toBe(1);
    expect(await measureStages()).toEqual(preHydration);
    expect(await readCls() - clsBefore404).toBe(0);
  });

  test('Phase 8 reveal observer stops RAF below 25%, plays on >=25%, and preserves first-time opening if revoked early', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'dark' });
    const probe = await watchDevice(page, '[data-project-slug="hybrid-graphrag-agent-platform"]');
    const graph = preview(page, 'hybrid-graphrag-agent-platform');

    await page.goto('/', { waitUntil: 'networkidle' });

    // Position GraphRAG so only ~12% of its height is visible at bottom of viewport (below 25% reveal threshold).
    await graph.stage.evaluate((el) => {
      const r = el.getBoundingClientRect();
      window.scrollBy({ top: r.top - window.innerHeight + Math.round(r.height * 0.12), behavior: 'instant' });
    });
    await graph.ready();
    const afterFirstFrame = (await probe()).frames;
    await page.waitForTimeout(1400);
    // Must NOT spin RAF while sitting below 25% visibility!
    expect((await probe()).frames).toBe(afterFirstFrame);

    // Revoke before ever reaching 25% reveal by scrolling back to top.
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await graph.poster();

    // Now center (>=25% visible): first-time opening animation MUST still play (>1 frame) and settle to 0 FPS.
    await graph.center();
    await graph.ready();
    await expect.poll(async () => (await probe()).frames, { timeout: 5000 }).toBeGreaterThan(afterFirstFrame + 2);
    await page.waitForTimeout(1500);
    const settled = (await probe()).frames;
    await page.waitForTimeout(1100);
    expect((await probe()).frames).toBe(settled);

    // After completion, scrolling away and back must NOT replay opening animation (draws 1 restored frame then rests).
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await graph.poster();
    await graph.center();
    await graph.ready();
    await page.waitForTimeout(300);
    const restored = (await probe()).frames;
    await page.waitForTimeout(1100);
    expect((await probe()).frames).toBe(restored);
  });

  test('Phase 8 short-viewport 10% reveal fallback ignores ~8% visibility, triggers at ~14% (<25%), and settles to 0 FPS', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'dark' });
    const probe = await watchDevice(page, '[data-project-slug="glasses-ecommerce"]');
    const phones = preview(page, 'glasses-ecommerce');
    const backdrop = phones.stage.locator('[data-backdrop-device="phones"]');

    await page.goto('/', { waitUntil: 'networkidle' });

    const scrollToFraction = async (fraction: number) =>
      phones.stage.evaluate((el, frac) => {
        const r = el.getBoundingClientRect();
        window.scrollBy({
          top: r.top - window.innerHeight + Math.round(r.height * frac),
          behavior: 'instant',
        });
        const next = el.getBoundingClientRect();
        const visibleH = Math.max(0, Math.min(next.bottom, window.innerHeight) - Math.max(next.top, 0));
        return { height: next.height, ratio: visibleH / next.height };
      }, fraction);

    // 1. At ~7.5% visible (>=5% preload, <10% short-viewport reveal): draws frame 1 only, does NOT reveal or spin RAF.
    const at8 = await scrollToFraction(0.075);
    expect(at8.height).toBeGreaterThan(390 * 0.8);
    expect(at8.ratio).toBeGreaterThanOrEqual(0.055);
    expect(at8.ratio).toBeLessThan(0.095);
    await phones.ready();
    await expect(backdrop).toHaveAttribute('data-visible', 'false');
    const framesAt8 = (await probe()).frames;
    await page.waitForTimeout(1100);
    expect((await probe()).frames).toBe(framesAt8);

    // 2. At ~14% visible (>=10% short-viewport fallback AND strictly <25% normal threshold): reveals, animates, then stops RAF.
    const at14 = await scrollToFraction(0.14);
    expect(at14.ratio).toBeGreaterThanOrEqual(0.11);
    expect(at14.ratio).toBeLessThan(0.22);
    await expect(backdrop).toHaveAttribute('data-visible', 'true');
    await expect.poll(async () => (await probe()).frames, { timeout: 5000 }).toBeGreaterThan(framesAt8 + 2);
    // The second phone starts 300ms late and moves for 1650ms. Check the
    // first draw that completes that timeline, including any frames between polls.
    const completionFrame = () => page.evaluate(start => {
      const times = window.previewProbe.frameTimes;
      let elapsed = 0;
      for (let i = start + 1; i < times.length; i++) {
        elapsed += (times[i] - times[i - 1]) / 1000;
        if (elapsed - 0.3 >= 1.65) return i + 1;
      }
      return 0;
    }, framesAt8);
    await expect.poll(completionFrame).toBeGreaterThan(framesAt8 + 2);
    const settled = await completionFrame();
    expect((await probe()).frames).toBe(settled);
    await page.waitForTimeout(1100);
    expect((await probe()).frames).toBe(settled);
  });

  test('Phase 8 supports desktop DPR 2 and window-wide mouse parallax from the copy column', async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 1366, height: 840 },
      deviceScaleFactor: 2,
      colorScheme: 'dark',
      reducedMotion: 'no-preference',
    });
    try {
      const page = await context.newPage();
      const probe = await watchDevice(page, '[data-project-slug="hybrid-graphrag-agent-platform"]');
      const graph = preview(page, 'hybrid-graphrag-agent-platform');
      await page.goto('/', { waitUntil: 'networkidle' });
      await graph.center();
      await graph.ready();

      const dpr = await graph.stage
        .locator('canvas')
        .evaluate((c: HTMLCanvasElement) => c.width / c.clientWidth);
      expect(dpr).toBeGreaterThan(1.9);
      expect(dpr).toBeLessThanOrEqual(2.05);

      await page.waitForTimeout(1500);
      const beforeMove = (await probe()).frames;
      const headingBox = await page
        .locator('#projects article[data-project-slug="hybrid-graphrag-agent-platform"] h3')
        .boundingBox();
      expect(headingBox).not.toBeNull();
      await page.mouse.move(headingBox!.x + 20, headingBox!.y + 10);
      await page.mouse.move(headingBox!.x + 140, headingBox!.y + 40);
      await expect.poll(async () => (await probe()).frames).toBeGreaterThan(beforeMove);
    } finally {
      await context.close();
    }
  });

  test('Phase 8 Contact Shadow explicitly disposes all GPU framebuffers and textures across 10 scroll cycles', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
      const fbos = new Map<WebGLFramebuffer, WebGL2RenderingContext>();
      const texs = new Map<WebGLTexture, WebGL2RenderingContext>();
      const counters = { createdFbos: 0, deletedFbos: 0, createdTextures: 0, deletedTextures: 0 };
      (window as unknown as {
        __readGpuStats?: () => {
          createdFbos: number;
          deletedFbos: number;
          createdTextures: number;
          deletedTextures: number;
          liveActiveFbos: number;
          liveActiveTextures: number;
        };
      }).__readGpuStats = () => ({
        ...counters,
        liveActiveFbos: [...fbos.values()].filter((gl) => !gl.isContextLost()).length,
        liveActiveTextures: [...texs.values()].filter((gl) => !gl.isContextLost()).length,
      });
      const proto = WebGL2RenderingContext.prototype;
      const isDevice = (gl: WebGL2RenderingContext) =>
        gl.canvas instanceof HTMLCanvasElement &&
        Boolean(gl.canvas.closest('[data-project-slug="hybrid-graphrag-agent-platform"] [data-preview-state]'));

      const origCreateFbo = proto.createFramebuffer;
      proto.createFramebuffer = function (...args) {
        const obj = origCreateFbo.apply(this, args);
        if (obj && isDevice(this)) {
          fbos.set(obj, this);
          counters.createdFbos += 1;
        }
        return obj;
      };
      const origDeleteFbo = proto.deleteFramebuffer;
      proto.deleteFramebuffer = function (obj) {
        if (obj && fbos.has(obj)) {
          fbos.delete(obj);
          counters.deletedFbos += 1;
        }
        return origDeleteFbo.call(this, obj);
      };
      const origCreateTex = proto.createTexture;
      proto.createTexture = function (...args) {
        const obj = origCreateTex.apply(this, args);
        if (obj && isDevice(this)) {
          texs.set(obj, this);
          counters.createdTextures += 1;
        }
        return obj;
      };
      const origDeleteTex = proto.deleteTexture;
      proto.deleteTexture = function (obj) {
        if (obj && texs.has(obj)) {
          texs.delete(obj);
          counters.deletedTextures += 1;
        }
        return origDeleteTex.call(this, obj);
      };
    });

    const graph = preview(page, 'hybrid-graphrag-agent-platform');
    await page.goto('/', { waitUntil: 'networkidle' });
    await graph.center();
    await graph.ready();

    const readStats = () =>
      page.evaluate(() =>
        (window as unknown as {
          __readGpuStats: () => {
            createdFbos: number;
            deletedFbos: number;
            createdTextures: number;
            deletedTextures: number;
            liveActiveFbos: number;
            liveActiveTextures: number;
          };
        }).__readGpuStats()
      );

    // 10 scroll round-trips must explicitly dispose both shadow FBOs (>=2/cycle) and
    // shadow+screen textures (>=3/cycle), leaving 0 resources on any active WebGL context!
    for (let i = 0; i < 10; i++) {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await graph.poster();
      const statsOff = await readStats();
      expect(statsOff.deletedFbos, `cycle ${i} both shadow FBOs disposed`).toBeGreaterThanOrEqual(2 * (i + 1));
      expect(statsOff.deletedTextures, `cycle ${i} shadow + screen textures disposed`).toBeGreaterThanOrEqual(
        3 * (i + 1)
      );
      expect(statsOff.liveActiveFbos, `cycle ${i} zero active FBOs`).toBe(0);
      expect(statsOff.liveActiveTextures, `cycle ${i} zero active textures`).toBe(0);

      await graph.center();
      await graph.ready();
    }
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await graph.poster();
    const finalStats = await readStats();
    expect(finalStats.deletedFbos).toBeGreaterThanOrEqual(22);
    expect(finalStats.deletedTextures).toBeGreaterThanOrEqual(33);
    expect(finalStats.liveActiveFbos).toBe(0);
    expect(finalStats.liveActiveTextures).toBe(0);
  });

  test('Phase 8 keeps zero horizontal overflow before scrolling to previews', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'dark' });
    await page.goto('/', { waitUntil: 'networkidle' });

    for (const width of [320, 360, 375, 390, 768, 1024, 1280, 1366, 1920]) {
      await page.setViewportSize({ width, height: 840 });
      for (const fontScale of width === 320 || width === 390 || width === 1366 ? [100, 150, 200] : [100]) {
        await page.evaluate((s) => {
          document.documentElement.style.fontSize = `${s}%`;
        }, fontScale);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${width}px @ ${fontScale}% overflow`).toBeLessThanOrEqual(0);
      }
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '100%';
      });
    }
  });

  for (const slug of ['hybrid-graphrag-agent-platform', 'glasses-ecommerce', 'reactivities']) {
    test(`Phase 8 live 3D horizontal overflow across widths and font scales — ${slug}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'dark' });
      await page.goto('/', { waitUntil: 'networkidle' });
      const card = preview(page, slug);
      for (const width of [320, 359, 360, 375, 390, 768, 1024, 1280, 1366, 1920]) {
        await page.setViewportSize({ width, height: 840 });
        for (const scale of [320, 390, 1366].includes(width) ? [100, 125, 150, 200, 100] : [100]) {
          await test.step(`${width}px / ${scale}%`, async () => {
            await page.evaluate(s => { document.documentElement.style.fontSize = s + '%'; }, scale);
            await card.center();
            const fits = await card.stage.evaluate(el => el.getBoundingClientRect().width >= 312);
            if (fits) {
              await card.ready();
              await expect(card.stage.locator('canvas')).toHaveCount(1);
            } else {
              await card.poster();
            }
            await expect(card.stage).toBeInViewport();
            const geometry = await card.stage.evaluate(el => {
              const stage = el.getBoundingClientRect();
              const canvas = el.querySelector('canvas')?.getBoundingClientRect();
              const text = el.closest('article')!.children[1].getBoundingClientRect();
              const bounds = canvas ?? stage;
              return {
                overflow: document.documentElement.scrollWidth - innerWidth,
                hasCanvas: !!canvas,
                width: bounds.width,
                height: bounds.height,
                stageLeft: stage.left,
                stageRight: stage.right,
                expandedLaptop: el.getAttribute('data-device') === 'laptop' && bounds.width > stage.width + 1,
                left: bounds.left,
                right: bounds.right,
                bottomDrift: bounds.bottom - stage.bottom,
                textOverlap: Math.min(bounds.right, text.right) - Math.max(bounds.left, text.left) > 1 &&
                  Math.min(bounds.bottom, text.bottom) - Math.max(bounds.top, text.top) > 1,
              };
            });
            expect(geometry.hasCanvas).toBe(fits);
            expect(geometry.width).toBeGreaterThan(0);
            expect(geometry.stageLeft).toBeGreaterThanOrEqual(0);
            expect(geometry.stageRight).toBeLessThanOrEqual(width);
            // Desktop intentionally expands the transparent surface to 106–120%.
            // Check the projected chassis at all sampled poses, including extreme tilts.
            if (geometry.expandedLaptop) {
              const box = await projectLaptopEnvelope(geometry.width, geometry.height);
              expect(geometry.left + box.x).toBeGreaterThanOrEqual(0);
              expect(geometry.left + box.x + box.w).toBeLessThanOrEqual(width);
            } else {
              expect(geometry.left).toBeGreaterThanOrEqual(0);
              expect(geometry.right).toBeLessThanOrEqual(width);
            }
            expect(geometry.bottomDrift).toBeLessThanOrEqual(1);
            expect(geometry.textOverlap).toBe(false);
            expect(geometry.overflow).toBeLessThanOrEqual(0);
          });
        }
      }
    });
  }

  test('Phase 8 keeps zero Axe violations with live 3D in dark and light themes', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'dark' });
    await page.goto('/', { waitUntil: 'networkidle' });

    for (const scheme of ['dark', 'light'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await preview(page, 'hybrid-graphrag-agent-platform').center();
      await preview(page, 'hybrid-graphrag-agent-platform').ready();
      const results = await new AxeBuilder({ page }).include('#projects').analyze();
      expect(results.violations, `Axe #projects ${scheme}`).toEqual([]);
    }
  });

  test('Phase 8 desktop decorative bleed keeps zero text-column overlap and unclipped focus rings across breakpoints', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'dark' });
    await page.goto('/', { waitUntil: 'networkidle' });

    for (const width of [1024, 1280, 1366, 1920]) {
      await page.setViewportSize({ width, height: 840 });
      for (const slug of ['hybrid-graphrag-agent-platform', 'glasses-ecommerce', 'reactivities']) {
        const article = page.locator(`#projects article[data-project-slug="${slug}"]`);
        await article.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        const stage = preview(page, slug);
        await stage.ready();
        const geom = await article.evaluate((art) => {
          const canvas = art.querySelector('canvas')!;
          const h3 = art.querySelector('h3')!;
          const link = art.querySelector('a')!;
          const cr = canvas.getBoundingClientRect();
          const tr = h3.getBoundingClientRect();
          const lr = link.getBoundingClientRect();
          const overlapX = Math.min(cr.right, tr.right) - Math.max(cr.left, tr.left);
          const overlapY = Math.min(cr.bottom, tr.bottom) - Math.max(cr.top, tr.top);
          return {
            overlapsText: overlapX > 1 && overlapY > 1,
            linkLeft: lr.left,
            linkRight: lr.right,
            innerWidth: window.innerWidth,
          };
        });
        expect(geom.overlapsText, `${slug} at ${width}px must not overlap text`).toBe(false);
        expect(geom.linkLeft, `${slug} focus ring left edge`).toBeGreaterThanOrEqual(4);
        expect(geom.linkRight, `${slug} focus ring right edge`).toBeLessThanOrEqual(geom.innerWidth - 4);
      }
    }
  });

  test('Glasses renders independently of storefront poster and falls back cleanly when both fail', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    let abortedPosterRequests = 0;
    await page.route(
      (url) => url.href.includes('glasses-ecommerce-preview'),
      (route) => {
        abortedPosterRequests += 1;
        return route.abort();
      }
    );
    const pair = preview(page, 'glasses-ecommerce');
    await page.goto('/', { waitUntil: 'networkidle' });
    await pair.center();
    await pair.ready();
    expect(abortedPosterRequests).toBeGreaterThanOrEqual(1);
    await expect(pair.stage.locator('canvas')).toHaveCount(1);
    expect(errors).toEqual([]);

    // Double failure: both storefront poster and phone screen texture fail -> graceful fallback link + alt text.
    await page.route('**/images/devices/glasses-lenses.webp', (route) => route.fulfill({ status: 404 }));
    await page.goto('/', { waitUntil: 'networkidle' });
    await pair.center();
    await expect(pair.stage).toHaveAttribute('data-preview-state', 'failed');
    await expect(pair.stage.locator('canvas')).toHaveCount(0);
    await expect(pair.stage.locator('img')).toHaveAttribute('alt', /Glasses/i);
    const link = pair.stage.locator('xpath=ancestor::a');
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAccessibleName(/Read .*Glasses.*case study/i);
    await link.press('Enter');
    await expect(page).toHaveURL(/\/projects\/glasses-ecommerce$/);
    expect(errors).toEqual([]);
  });

  test('/models/:path* serves Cache-Control and all four security headers', async ({ request }) => {
    for (const modelPath of ['/models/portfolio/macbook-pro.glb', '/models/portfolio/iphone-11.glb']) {
      const res = await request.get(modelPath, { maxRedirects: 0 });
      expect(res.status(), modelPath).toBe(200);
      expect(header(res, 'cache-control')).toBe('public, max-age=3600, stale-while-revalidate=86400');
      expect(header(res, 'x-content-type-options')).toBe('nosniff');
      expect(header(res, 'x-frame-options')).toBe('DENY');
      expect(header(res, 'referrer-policy')).toBe('strict-origin-when-cross-origin');
      expect(header(res, 'permissions-policy').split(',').map((s) => s.trim()).sort()).toEqual([
        'camera=()',
        'geolocation=()',
        'microphone=()',
      ]);
    }
  });
});

test.describe('7C.3 — Theme preferences contrast, single focus ring, and corrupted storage resilience', () => {
  test('desktop Theme preferences chevron keeps >= 3:1 composited contrast while mobile stays transparent', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });

    for (const [width, height, colorScheme] of [
      [1024, 768, 'dark'],
      [1024, 768, 'light'],
      [1366, 840, 'dark'],
      [1366, 840, 'light'],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme });
      await page.goto('/', { waitUntil: 'networkidle' });

      const chevron = page.getByRole('button', { name: 'Theme preferences' });
      const rect = await chevron.boundingBox();
      expect(rect?.width).toBeCloseTo(30, 0);
      expect(rect?.height).toBeCloseTo(40, 0);

      // 1. Over Hero
      expect(await measureButtonIconContrast(chevron), `${width} ${colorScheme} hero`).toBeGreaterThanOrEqual(3);

      // 2. Over bright white GraphRAG screenshot
      await page.evaluate(() => {
        const img = document.querySelector('#projects [data-project-slug="hybrid-graphrag-agent-platform"] img');
        if (img) {
          const r = img.getBoundingClientRect();
          window.scrollTo(0, window.scrollY + r.top - 16);
        }
      });
      expect(await measureButtonIconContrast(chevron), `${width} ${colorScheme} graphrag`).toBeGreaterThanOrEqual(3);

      // 3. Hover, isolated keyboard focus (:focus-visible), and expanded states over bright screenshot
      await chevron.hover();
      expect(await measureButtonIconContrast(chevron), `${width} ${colorScheme} hover`).toBeGreaterThanOrEqual(3);
      await page.mouse.move(4, 4);
      await page.locator('aside a').last().focus();
      await page.keyboard.press('Tab');
      await expect(chevron).toBeFocused();
      expect(await chevron.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
      expect(await measureButtonIconContrast(chevron), `${width} ${colorScheme} keyboard focus`).toBeGreaterThanOrEqual(3);
      await chevron.click();
      expect(await measureButtonIconContrast(chevron), `${width} ${colorScheme} expanded`).toBeGreaterThanOrEqual(3);
      await page.keyboard.press('Escape');

      // 4. Over Footer
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      expect(await measureButtonIconContrast(chevron), `${width} ${colorScheme} footer`).toBeGreaterThanOrEqual(3);
    }

    // Mobile < 1024px keeps the transparent icon button inside the sticky header.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'networkidle' });
    const mobileChevron = page.getByRole('button', { name: 'Theme preferences' });
    await expect(mobileChevron).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  });

  test('radio focus renders a single indicator in Light, Dark, and Forced Colors', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await page.emulateMedia({ reducedMotion: 'reduce' });

    for (const [colorScheme, forcedColors] of [
      ['light', 'none'],
      ['dark', 'none'],
      ['dark', 'active'],
      ['light', 'active'],
    ] as const) {
      await page.emulateMedia({ colorScheme, forcedColors });
      await page.goto('/uses', { waitUntil: 'networkidle' });
      await page.evaluate(() => localStorage.removeItem('theme'));
      await page.reload({ waitUntil: 'networkidle' });
      const opener = page.getByRole('button', { name: 'Theme preferences' });
      await opener.focus();
      await page.keyboard.press('Enter');
      await page.keyboard.press('ArrowDown');
      if (colorScheme === 'dark') await page.keyboard.press('ArrowDown');

      const radio = page.getByRole('radio', { name: colorScheme === 'dark' ? 'Dark' : 'Light', exact: true });
      await expect(radio).toBeFocused();
      const styles = await radio.evaluate((input) => {
        const label = input.closest('label')!;
        const ls = getComputedStyle(label);
        const is = getComputedStyle(input);
        return {
          labelStyle: ls.outlineStyle,
          inputStyle: is.outlineStyle,
          inputColor: is.outlineColor,
        };
      });

      if (forcedColors === 'none') {
        expect(styles.labelStyle, `${colorScheme} label`).toBe('solid');
        expect(styles.inputColor, `${colorScheme} input transparent`).toBe('rgba(0, 0, 0, 0)');
      } else {
        expect(styles.labelStyle, `${colorScheme} forced label`).toBe('none');
        expect(styles.inputStyle, `${colorScheme} forced input style`).not.toBe('none');
        expect(styles.inputColor, `${colorScheme} forced input visible color`).not.toBe('rgba(0, 0, 0, 0)');
      }
    }
  });

  for (const colorScheme of ['dark', 'light'] as const) {
    for (const badValue of ['sepia', 'auto', 'foo bar', '', 'hidden', 'invisible', 'opacity-0']) {
      test(`corrupted localStorage.theme=${JSON.stringify(badValue)} recovers cleanly under OS ${colorScheme}`, async ({
        browser,
        baseURL,
      }) => {
        const context = await browser.newContext({
          baseURL,
          viewport: { width: 1366, height: 840 },
          colorScheme,
          reducedMotion: 'reduce',
        });
        try {
          const page = await context.newPage();
          const errors: string[] = [];
          page.on('pageerror', (err) => errors.push(err.message));
          await page.addInitScript((val) => {
            if (!sessionStorage.getItem('theme-seeded')) {
              localStorage.setItem('theme', val);
              sessionStorage.setItem('theme-seeded', '1');
            }
          }, badValue);

          await page.goto('/', { waitUntil: 'networkidle' });
          expect(errors, `${colorScheme}/${JSON.stringify(badValue)}`).toEqual([]);

          const docState = await page.evaluate(() => {
            const html = document.documentElement;
            const cs = getComputedStyle(html);
            return {
              classes: [...html.classList],
              dataTheme: html.getAttribute('data-theme'),
              display: cs.display,
              visibility: cs.visibility,
              opacity: cs.opacity,
            };
          });
          expect(docState.display, `${colorScheme}/${badValue} display`).not.toBe('none');
          expect(docState.visibility, `${colorScheme}/${badValue} visibility`).toBe('visible');
          expect(docState.opacity, `${colorScheme}/${badValue} opacity`).toBe('1');
          expect(docState.classes, `${colorScheme}/${badValue} classes`).toEqual([colorScheme]);
          expect(docState.dataTheme, `${colorScheme}/${badValue} data-theme`).toBe(colorScheme);

          // Confirm primary content is visible and interactive on the very first load.
          await expect(page.locator('main h1')).toBeVisible();

          const expectedNext = colorScheme === 'dark' ? 'light' : 'dark';
          const quick = page.getByRole('button', { name: `Switch to ${expectedNext} mode` });
          await expect(quick).toBeVisible();
          const bgBefore = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
          await quick.click();
          await expect(page.getByRole('button', { name: `Switch to ${colorScheme} mode` })).toBeVisible();
          const bgAfter = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
          expect(bgAfter).not.toBe(bgBefore);

          // Return to System and confirm live OS switching works even under reduced motion on Hero.
          await page.getByRole('button', { name: 'Theme preferences' }).click();
          await page.getByRole('radio', { name: 'System', exact: true }).click();
          const opposite = colorScheme === 'dark' ? 'light' : 'dark';
          await page.emulateMedia({ colorScheme: opposite });
          await expect(page.getByRole('button', { name: `Switch to ${colorScheme} mode` })).toBeVisible();
          expect(errors).toEqual([]);
        } finally {
          await context.close();
        }
      });
    }
  }

  test('delayed-JS tab removes bootstrapped hidden class even after sibling tab cleans or switches storage', async ({
    browser,
    baseURL,
  }) => {
    for (const scenario of ['siblingSanitizes', 'siblingSwitchesLight'] as const) {
      const context = await browser.newContext({
        baseURL,
        viewport: { width: 1366, height: 840 },
        colorScheme: 'dark',
        reducedMotion: 'reduce',
      });
      try {
        const writer = await context.newPage();
        const errors: string[] = [];
        context.on('page', (p) => p.on('pageerror', (err) => errors.push(err.message)));
        await writer.goto('/uses', { waitUntil: 'networkidle' });
        await writer.evaluate(() => localStorage.setItem('theme', 'hidden'));

        const delayed = await context.newPage();
        let releaseJs!: () => void;
        const gate = new Promise<void>((resolve) => {
          releaseJs = resolve;
        });
        await delayed.route('**/_next/static/**/*.js', async (route) => {
          await gate;
          await route.continue().catch(() => {});
        });

        try {
          await delayed.goto('/', { waitUntil: 'commit' });
          await delayed.locator('main h1').waitFor({ state: 'attached' });
          // Verify an unrelated class on <html> is preserved while only 'hidden' is stripped.
          await delayed.evaluate(() => document.documentElement.classList.add('custom-ext'));
          await expect(delayed.locator('html')).toHaveAttribute('data-theme', 'hidden');

          if (scenario === 'siblingSanitizes') {
            const cleaner = await context.newPage();
            await cleaner.goto('/', { waitUntil: 'networkidle' });
            await cleaner.close();
          } else {
            await writer.getByRole('button', { name: 'Switch to light mode' }).click();
          }
        } finally {
          releaseJs();
        }

        await delayed.waitForLoadState('networkidle');
        await expect(delayed.locator('aside[data-sidebar-ready="true"]')).toHaveCount(1);
        const expectedPalette = scenario === 'siblingSwitchesLight' ? 'light' : 'dark';
        const state = await delayed.evaluate(() => ({
          classes: [...document.documentElement.classList].sort(),
          dataTheme: document.documentElement.getAttribute('data-theme'),
          display: getComputedStyle(document.documentElement).display,
        }));
        expect(state.display, scenario).not.toBe('none');
        expect(state.dataTheme, scenario).toBe(expectedPalette);
        expect(state.classes, scenario).toEqual(['custom-ext', expectedPalette].sort());
        await expect(delayed.locator('main h1')).toBeVisible();
        expect(errors, scenario).toEqual([]);
      } finally {
        await context.close();
      }
    }
  });

  test('same-origin iframe sessionStorage writes never alter theme or crash parent document', async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 1366, height: 840 },
      colorScheme: 'dark',
      reducedMotion: 'reduce',
    });
    try {
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (err) => errors.push(err.message));
      await page.goto('/', { waitUntil: 'networkidle' });
      await expect(page.locator('html')).toHaveClass(/^dark$/);

      await page.evaluate(() => {
        const frame = document.createElement('iframe');
        frame.id = 'session-storage-probe';
        document.body.appendChild(frame);
      });
      const frame = await (await page.locator('#session-storage-probe').elementHandle())!.contentFrame();
      expect(frame).not.toBeNull();

      for (const value of ['light', 'dark', 'hidden', 'foo bar']) {
        await page.evaluate(() => {
          (window as unknown as { __probeSettled?: boolean }).__probeSettled = false;
          window.addEventListener(
            'storage',
            (e) => {
              if (e.key === '__session_sentinel__') {
                (window as unknown as { __probeSettled?: boolean }).__probeSettled = true;
              }
            },
            { once: true }
          );
        });
        await frame!.evaluate((v) => {
          sessionStorage.setItem('theme', v);
          sessionStorage.setItem('__session_sentinel__', v);
        }, value);
        await expect
          .poll(() => page.evaluate(() => Boolean((window as unknown as { __probeSettled?: boolean }).__probeSettled)))
          .toBe(true);
        await expect(page.locator('html')).toHaveClass(/^dark$/);
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
        expect(await page.evaluate(() => localStorage.getItem('theme'))).toBeNull();
        await expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeVisible();
      }
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('cross-tab invalid, removeItem, clear(), and 3-tab sequences converge passively with zero write-backs or loops', async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 1366, height: 840 },
      colorScheme: 'dark',
      reducedMotion: 'reduce',
    });
    try {
      const tab1 = await context.newPage();
      const tab2 = await context.newPage();
      const tab3 = await context.newPage();
      const errors: string[] = [];
      for (const p of [tab1, tab2, tab3]) p.on('pageerror', (err) => errors.push(err.message));

      // Instrument observer tabs to count unintended localStorage.setItem('theme', ...) write-backs
      // and verify storage events never loop.
      const installCounters = () => {
        const state = { themeWrites: 0, themeEvents: 0 };
        (window as unknown as { __themeCounters?: typeof state }).__themeCounters = state;
        const origSet = Storage.prototype.setItem;
        Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
          if (this === window.localStorage && key === 'theme') state.themeWrites += 1;
          return origSet.call(this, key, value);
        };
        window.addEventListener(
          'storage',
          (e) => {
            if (e.key === 'theme' || e.key === null) state.themeEvents += 1;
          },
          true
        );
      };
      await tab1.addInitScript(installCounters);
      await tab3.addInitScript(installCounters);

      await Promise.all([
        tab1.goto('/', { waitUntil: 'networkidle' }),
        tab2.goto('/uses', { waitUntil: 'networkidle' }),
        tab3.goto('/projects', { waitUntil: 'networkidle' }),
      ]);

      const waitCrossTabSettled = async (tag: string) => {
        await Promise.all(
          [tab1, tab3].map((p) =>
            p.evaluate((t) => {
              (window as unknown as Record<string, boolean>)[`__settled_${t}`] = false;
              window.addEventListener(
                'storage',
                (e) => {
                  if (e.key === '__sync_sentinel__' && e.newValue === t) {
                    (window as unknown as Record<string, boolean>)[`__settled_${t}`] = true;
                  }
                },
                { once: true }
              );
            }, tag)
          )
        );
        await tab2.evaluate((t) => localStorage.setItem('__sync_sentinel__', t), tag);
        for (const p of [tab1, tab3]) {
          await expect
            .poll(() => p.evaluate((t) => Boolean((window as unknown as Record<string, boolean>)[`__settled_${t}`]), tag))
            .toBe(true);
        }
      };

      const resetCounters = () =>
        Promise.all(
          [tab1, tab3].map((p) =>
            p.evaluate(() => {
              const c = (window as unknown as { __themeCounters: { themeWrites: number; themeEvents: number } })
                .__themeCounters;
              c.themeWrites = 0;
              c.themeEvents = 0;
            })
          )
        );

      const sequences: {
        name: string;
        start: 'dark' | 'light';
        expectedStorage: string | null;
        expectedClass: 'dark' | 'light';
        run: () => Promise<void>;
      }[] = [
        {
          name: 'invalid-only-foo-bar',
          start: 'dark',
          expectedStorage: 'foo bar',
          expectedClass: 'dark',
          run: () => tab2.evaluate(() => localStorage.setItem('theme', 'foo bar')),
        },
        {
          name: 'foo-bar-then-light',
          start: 'dark',
          expectedStorage: 'light',
          expectedClass: 'light',
          run: () =>
            tab2.evaluate(() => {
              localStorage.setItem('theme', 'foo bar');
              localStorage.setItem('theme', 'light');
            }),
        },
        {
          name: 'hidden-then-button-light',
          start: 'dark',
          expectedStorage: 'light',
          expectedClass: 'light',
          run: async () => {
            await tab2.evaluate(() => localStorage.setItem('theme', 'hidden'));
            await tab2.getByRole('button', { name: 'Switch to light mode' }).click();
          },
        },
        {
          name: 'remove-only',
          start: 'light',
          expectedStorage: null,
          expectedClass: 'dark',
          run: () => tab2.evaluate(() => localStorage.removeItem('theme')),
        },
        {
          name: 'remove-then-light',
          start: 'dark',
          expectedStorage: 'light',
          expectedClass: 'light',
          run: () =>
            tab2.evaluate(() => {
              localStorage.removeItem('theme');
              localStorage.setItem('theme', 'light');
            }),
        },
        {
          name: 'remove-then-dark',
          start: 'light',
          expectedStorage: 'dark',
          expectedClass: 'dark',
          run: () =>
            tab2.evaluate(() => {
              localStorage.removeItem('theme');
              localStorage.setItem('theme', 'dark');
            }),
        },
        {
          name: 'remove-then-system',
          start: 'light',
          expectedStorage: 'system',
          expectedClass: 'dark',
          run: () =>
            tab2.evaluate(() => {
              localStorage.removeItem('theme');
              localStorage.setItem('theme', 'system');
            }),
        },
        {
          name: 'remove-then-invalid',
          start: 'light',
          expectedStorage: 'hidden',
          expectedClass: 'dark',
          run: () =>
            tab2.evaluate(() => {
              localStorage.removeItem('theme');
              localStorage.setItem('theme', 'hidden');
            }),
        },
        {
          name: 'clear-only',
          start: 'light',
          expectedStorage: null,
          expectedClass: 'dark',
          run: () => tab2.evaluate(() => localStorage.clear()),
        },
      ];

      for (const [idx, item] of sequences.entries()) {
        await tab2.evaluate((t) => localStorage.setItem('theme', t), item.start);
        await expect(tab1.locator('html')).toHaveClass(new RegExp(`^${item.start}$`));
        await expect(tab3.locator('html')).toHaveClass(new RegExp(`^${item.start}$`));
        await resetCounters();

        await item.run();
        await waitCrossTabSettled(`${idx}-${item.name}`);

        expect(await tab1.evaluate(() => localStorage.getItem('theme')), item.name).toBe(item.expectedStorage);
        await expect(tab1.locator('html')).toHaveClass(new RegExp(`^${item.expectedClass}$`));
        await expect(tab3.locator('html')).toHaveClass(new RegExp(`^${item.expectedClass}$`));

        for (const [label, obs] of [['tab1', tab1], ['tab3', tab3]] as const) {
          const counts = await obs.evaluate(
            () =>
              (window as unknown as { __themeCounters: { themeWrites: number; themeEvents: number } }).__themeCounters
          );
          expect(counts.themeWrites, `${item.name} ${label} zero write-backs`).toBe(0);
          expect(counts.themeEvents, `${item.name} ${label} bounded event count`).toBeLessThanOrEqual(4);
        }
      }

      // Reloading after leftover invalid storage sanitizes cleanly without writing 'system'.
      await tab2.evaluate(() => localStorage.setItem('theme', 'foo bar'));
      await tab1.reload({ waitUntil: 'networkidle' });
      expect(await tab1.evaluate(() => localStorage.getItem('theme'))).toBeNull();
      await expect(tab1.locator('html')).toHaveClass(/^dark$/);
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('hash popstate Back and Forward dismiss Theme preferences and System radio has no dangling aria-describedby', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.goto('/', { waitUntil: 'networkidle' });

    const opener = page.getByRole('button', { name: 'Theme preferences' });
    await opener.click();
    const systemRadio = page.getByRole('radio', { name: 'System', exact: true });
    await expect(systemRadio).toBeFocused();
    const describedBy = await systemRadio.getAttribute('aria-describedby');
    if (describedBy) {
      await expect(page.locator(`[id="${describedBy}"]`)).toHaveCount(1);
    }
    await page.keyboard.press('Escape');

    // Navigate via hash to /#projects, open preferences, Back -> closes, reopen, Forward -> closes.
    await page.locator('aside nav a[href="/#projects"]').click();
    await expect(page).toHaveURL(/\/#projects$/);
    await opener.click();
    await expect(opener).toHaveAttribute('aria-expanded', 'true');
    await expect(systemRadio).toBeFocused();
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(opener).toHaveAttribute('aria-expanded', 'false');

    await opener.click();
    await expect(opener).toHaveAttribute('aria-expanded', 'true');
    await page.goForward();
    await expect(page).toHaveURL(/\/#projects$/);
    await expect(opener).toHaveAttribute('aria-expanded', 'false');
  });
});
