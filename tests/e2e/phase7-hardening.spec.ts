import { expect, test, type APIResponse, type Locator } from '@playwright/test';
import sharp from 'sharp';
import { expectNodeInFrame } from './helpers/diagram';
import { preview } from './helpers/project-preview';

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

async function canvasPixels(canvas: Locator) {
  const shot = await canvas.screenshot({ animations: 'disabled' });
  const { data, info } = await sharp(shot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return (x: number, y: number, w: number, h: number, match: (r: number, g: number, b: number) => boolean) => {
    let count = 0;
    for (let row = Math.floor(y * info.height); row < (y + h) * info.height; row++) {
      for (let col = Math.floor(x * info.width); col < (x + w) * info.width; col++) {
        const i = (row * info.width + col) * info.channels;
        if (match(data[i], data[i + 1], data[i + 2])) count++;
      }
    }
    return count;
  };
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

test.describe('7C.2 — Phase 7B 3D lifecycle, Glasses threshold, and /models headers', () => {
  test('concurrent laptop previews deduplicate macbook-pro.glb to one network fetch', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 2400 });
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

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

    // Confirm both laptops still display their own distinct screen textures.
    await expect
      .poll(async () => {
        const feedCount = await canvasPixels(reactivities.stage.locator('canvas'));
        const graphCount = await canvasPixels(graph.stage.locator('canvas'));
        const feedBlueBanner = feedCount(0.25, 0.15, 0.5, 0.06, (r, g, b) => b > 95 && b > r + 60);
        const graphWhiteCanvas = graphCount(0.25, 0.15, 0.5, 0.4, (r, g, b) => Math.min(r, g, b) > 220);
        return feedBlueBanner > 250 && graphWhiteCanvas > 2000;
      }, { timeout: 10000 })
      .toBe(true);
  });

  test('Glasses enforces 275px boundary, activates at 508/520/1024px without re-downloading on font scale', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
    const pair = preview(page, 'glasses-ecommerce');
    const slotHeight = () =>
      pair.stage.evaluate((el) => {
        const slot = el.querySelector<HTMLElement>(':scope > div[aria-hidden="true"] > div');
        return slot ? slot.clientHeight : 0;
      });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'networkidle' });

    // Below threshold: 390px, 500px, and exact 274px boundary (506px) stay on poster.
    for (const [width, exactHeight] of [[390, null], [500, null], [506, 274]] as const) {
      await page.setViewportSize({ width, height: 844 });
      await pair.center();
      await pair.poster();
      const h = await slotHeight();
      expect(h, `width ${width}`).toBeLessThan(275);
      if (exactHeight !== null) expect(h, `exact boundary width ${width}`).toBe(exactHeight);
    }

    // Exact 275px (508px), 276px (510px), 520px, and 1024px desktop (Light & Dark) activate dual iPhones cleanly.
    for (const [width, height, scheme, exactHeight] of [
      [508, 844, 'light', 275],
      [510, 844, 'light', 276],
      [520, 844, 'light', null],
      [1024, 768, 'light', null],
      [1024, 768, 'dark', null],
    ] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height });
      await pair.center();
      await pair.ready();
      const h = await slotHeight();
      expect(h, `${width}x${height} ${scheme}`).toBeGreaterThanOrEqual(275);
      if (exactHeight !== null) expect(h, `exact boundary width ${width}`).toBe(exactHeight);
      await expect(pair.stage.locator('canvas')).toHaveCount(1);
    }

    // Font scaling 100 -> 125 -> 150 -> 200 -> 100% at 512px and 1024px respects the 275px threshold
    // and restores 3D from cache without re-downloading iphone-11.glb or screen WebPs.
    const glassesAssetRequests: string[] = [];
    page.on('request', (req) => {
      const p = new URL(req.url()).pathname;
      if (p.includes('iphone-11.glb') || p.includes('/images/devices/')) glassesAssetRequests.push(p);
    });
    for (const [width, height] of [[512, 844], [1024, 768]] as const) {
      await page.setViewportSize({ width, height });
      await pair.center();
      await pair.ready();
      for (const size of [100, 125, 150, 200, 100]) {
        await page.evaluate((s) => {
          document.documentElement.style.fontSize = `${s}%`;
        }, size);
        await pair.center();
        const h = await slotHeight();
        if (h >= 275) await pair.ready();
        else await pair.poster();
      }
      await pair.ready();
    }
    expect(glassesAssetRequests).toEqual([]);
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
