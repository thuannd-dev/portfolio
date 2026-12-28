import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

function getHeroSphereChunkPaths(): string[] {
  const manifestPath = path.join(process.cwd(), '.next', 'react-loadable-manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<
    string,
    { files?: string[] }
  >;
  const entry = Object.entries(manifest).find(([key]) => key.includes('hero-sphere-canvas'));
  if (!entry || !Array.isArray(entry[1].files) || entry[1].files.length === 0) {
    throw new Error('Could not find hero-sphere-canvas chunks in .next/react-loadable-manifest.json');
  }
  return entry[1].files.map((file) => `/_next/${file.replace(/^\/+/, '')}`);
}

test.describe('Phase 5B — Mobile Drawer full-modal, Filter URL sync & Hero Reduced Motion', () => {
  test('Mobile Drawer locks header and skip-link with inert, disables reduced-motion slide, and cleans up on desktop resize', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/projects', { waitUntil: 'networkidle' });

    const menuBtn = page.getByRole('button', { name: 'Open navigation menu' });
    await menuBtn.click();

    const drawer = page.locator('#mobile-nav-drawer');
    await expect(drawer).toBeVisible();

    // Full-viewport overlay (top: 0) with immediate opacity 1 under reduced motion
    const drawerState = await drawer.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return {
        top: Math.round(r.top),
        height: Math.round(r.height),
        opacity: s.opacity,
        transform: s.transform,
      };
    });
    expect(drawerState.top).toBe(0);
    expect(drawerState.height).toBeGreaterThanOrEqual(840);
    expect(drawerState.opacity).toBe('1');
    expect(drawerState.transform).toBe('none');

    // Background main, mobile header, and skip-to-main link are ALL inert & aria-hidden
    for (const id of ['app-shell-main', 'mobile-site-header', 'skip-to-main']) {
      await expect(page.locator(`#${id}`)).toHaveAttribute('inert', '');
      await expect(page.locator(`#${id}`)).toHaveAttribute('aria-hidden', 'true');
    }

    // Header logo behind full-viewport modal cannot be clicked to navigate away
    const hitTargetIsDrawer = await page.evaluate(() => {
      const topLeftEl = document.elementFromPoint(24, 24);
      return Boolean(topLeftEl?.closest('#mobile-nav-drawer'));
    });
    expect(hitTargetIsDrawer).toBe(true);

    // Escape closes drawer, restores inert/aria-hidden and returns focus to menu button
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    for (const id of ['app-shell-main', 'mobile-site-header', 'skip-to-main']) {
      await expect(page.locator(`#${id}`)).not.toHaveAttribute('inert', '');
      await expect(page.locator(`#${id}`)).not.toHaveAttribute('aria-hidden', 'true');
    }
    await expect(menuBtn).toBeFocused();

    // Opening drawer then resizing to desktop (>= 1024px) auto-closes and unlocks body overflow
    await menuBtn.click();
    await expect(drawer).toBeVisible();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(drawer).toHaveCount(0);
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
    for (const id of ['app-shell-main', 'mobile-site-header', 'skip-to-main']) {
      await expect(page.locator(`#${id}`)).not.toHaveAttribute('inert', '');
    }
  });

  test('Projects & Articles filters sync with URL, preserve UTM, handle special characters, and survive Back/reload', async ({
    page,
  }) => {
    // 1. /projects deep link + UTM + Back/reload + invalid category normalization
    await page.goto('/projects?utm_source=linkedin', { waitUntil: 'networkidle' });
    const aiFilter = page.getByRole('button', { name: /AI & GraphRAG/i });
    await aiFilter.click();
    await expect(aiFilter).toHaveAttribute('aria-pressed', 'true');

    const projUrl = new URL(page.url());
    expect(projUrl.searchParams.get('category')).toBe('AI & GraphRAG');
    expect(projUrl.searchParams.get('utm_source')).toBe('linkedin');

    // Navigate into a project and click Back -> filter stays restored
    await page.locator('article a[href^="/projects/"]').first().click();
    await expect(page).toHaveURL(/\/projects\/.+/);
    await page.goBack({ waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: /AI & GraphRAG/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: /AI & GraphRAG/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.locator('main article')).toHaveCount(1);

    // Clicking same-route Footer <Link href="/projects"> resets filter immediately, and Back/Forward/Reload stay in sync
    await page.locator('footer a[href="/projects"]').click();
    await expect(page).toHaveURL(/\/projects$/);
    await expect(page.getByRole('button', { name: /^All\b/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.locator('main article')).toHaveCount(4);

    await page.goBack({ waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: /AI & GraphRAG/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.locator('main article')).toHaveCount(1);

    await page.goForward({ waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: /^All\b/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.locator('main article')).toHaveCount(4);

    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: /^All\b/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.locator('main article')).toHaveCount(4);

    // Invalid category normalizes safely to All
    await page.goto('/projects?category=NonExistentCategory&utm_source=linkedin', {
      waitUntil: 'networkidle',
    });
    await expect(page.getByRole('button', { name: /^All\b/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    // 2. /articles placeholder, Unicode + special chars (&, +, #), UTM preservation, empty state Clear filters & aria-live
    await page.goto('/articles?utm_source=recruiter', { waitUntil: 'networkidle' });
    const search = page.locator('input[type="search"]');
    await expect(search).toHaveAttribute('placeholder', 'Search articles...');

    await page.getByRole('button', { name: '.NET', exact: true }).click();
    await search.fill('SQL & C# + tiếng Việt');
    const artUrl = new URL(page.url());
    expect(artUrl.searchParams.get('tag')).toBe('.NET');
    expect(artUrl.searchParams.get('q')).toBe('SQL & C# + tiếng Việt');
    expect(artUrl.searchParams.get('utm_source')).toBe('recruiter');

    // Empty state renders Clear filters button and live region announces 0 matching articles
    const clearBtn = page.getByRole('button', { name: /Clear filters/i });
    await expect(clearBtn).toBeVisible();
    const liveStatus = page.locator('[aria-live="polite"]').filter({ hasText: /article/i });
    await expect(liveStatus).toContainText(/0/);

    // Reload preserves special-character query & tag
    await page.reload({ waitUntil: 'networkidle' });
    await expect(search).toHaveValue('SQL & C# + tiếng Việt');
    await expect(page.getByRole('button', { name: '.NET', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    // Clear filters removes tag & q while preserving utm_source
    await clearBtn.click();
    await expect(search).toHaveValue('');
    await expect(page.getByRole('button', { name: 'All', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    const clearedUrl = new URL(page.url());
    expect(clearedUrl.searchParams.get('tag')).toBeNull();
    expect(clearedUrl.searchParams.get('q')).toBeNull();
    expect(clearedUrl.searchParams.get('utm_source')).toBe('recruiter');

    // Select a matching tag, enter article, go Back -> tag stays active
    await page.getByRole('button', { name: 'Hybrid GraphRAG', exact: true }).click();
    await page.locator('main a[href^="/articles/"]').first().click();
    await expect(page).toHaveURL(/\/articles\/.+/);
    await page.goBack({ waitUntil: 'networkidle' });
    await expect(
      page.getByRole('button', { name: 'Hybrid GraphRAG', exact: true })
    ).toHaveAttribute('aria-pressed', 'true');

    // Same-route Footer <Link href="/articles"> resets unmatched search query & tag, and Back/Forward/Reload stay in sync
    await search.fill('unmatched_string');
    await expect(page.locator('main a[href^="/articles/"]')).toHaveCount(0);
    await page.locator('footer a[href="/articles"]').click();
    await expect(page).toHaveURL(/\/articles$/);
    await expect(search).toHaveValue('');
    await expect(page.getByRole('button', { name: 'All', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.locator('main a[href^="/articles/"]')).toHaveCount(3);

    await page.goBack({ waitUntil: 'networkidle' });
    await expect(search).toHaveValue('unmatched_string');
    await expect(page.locator('main a[href^="/articles/"]')).toHaveCount(0);

    await page.goForward({ waitUntil: 'networkidle' });
    await expect(search).toHaveValue('');
    await expect(page.locator('main a[href^="/articles/"]')).toHaveCount(3);

    await page.reload({ waitUntil: 'networkidle' });
    await expect(search).toHaveValue('');
    await expect(page.locator('main a[href^="/articles/"]')).toHaveCount(3);
  });

  test('Hero skips exact Three.js chunks from build manifest under reduced-motion and loads them on live toggle', async ({
    browser,
  }) => {
    const errors: string[] = [];
    const heroChunks = getHeroSphereChunkPaths();
    expect(heroChunks.length).toBeGreaterThan(0);

    // 1. Fresh context with reducedMotion: 'reduce' vs fresh context with 'no-preference'
    const noPrefCtx = await browser.newContext({
      viewport: { width: 1366, height: 800 },
      reducedMotion: 'no-preference',
    });
    const reducedCtx = await browser.newContext({
      viewport: { width: 1366, height: 800 },
      reducedMotion: 'reduce',
    });

    try {
      const noPrefPage = await noPrefCtx.newPage();
      const noPrefChunks = new Set<string>();
      noPrefPage.on('request', (req) => {
        if (req.url().includes('/_next/static/chunks/') && req.url().endsWith('.js')) {
          noPrefChunks.add(new URL(req.url()).pathname);
        }
      });
      await noPrefPage.goto('/', { waitUntil: 'networkidle' });
      await expect(noPrefPage.locator('#intro canvas')).toHaveCount(1);
      for (const chunkPath of heroChunks) {
        expect(noPrefChunks.has(chunkPath), `no-preference must load ${chunkPath}`).toBe(true);
      }

      const reducedPage = await reducedCtx.newPage();
      reducedPage.on('pageerror', (err) => errors.push(err.message));
      reducedPage.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text());
      });
      const reducedChunks = new Set<string>();
      reducedPage.on('request', (req) => {
        if (req.url().includes('/_next/static/chunks/') && req.url().endsWith('.js')) {
          reducedChunks.add(new URL(req.url()).pathname);
        }
      });
      await reducedPage.goto('/', { waitUntil: 'networkidle' });
      await expect(reducedPage.locator('#intro canvas')).toHaveCount(0);

      // Verify 0/N exact HeroSphere/Three.js chunks loaded via both network listener and PerformanceResourceTiming
      const reducedPerfResources = await reducedPage.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .map((e) => e.name)
          .filter((name) => name.includes('/_next/static/chunks/') && name.endsWith('.js'))
      );
      for (const chunkPath of heroChunks) {
        expect(reducedChunks.has(chunkPath), `reduced-motion must skip ${chunkPath}`).toBe(false);
        expect(
          reducedPerfResources.some((r) => r.endsWith(chunkPath)),
          `PerformanceResourceTiming must not include ${chunkPath}`
        ).toBe(false);
      }

      // 2. Live toggle no-preference -> reduce unmounts canvas cleanly
      await noPrefPage.emulateMedia({ reducedMotion: 'reduce' });
      await expect(noPrefPage.locator('#intro canvas')).toHaveCount(0);

      // 3. Live toggle reduce -> no-preference lazy-loads all exact HeroSphere chunks and mounts canvas
      await reducedPage.emulateMedia({ reducedMotion: 'no-preference' });
      await expect(reducedPage.locator('#intro canvas')).toHaveCount(1);
      for (const chunkPath of heroChunks) {
        expect(
          reducedChunks.has(chunkPath),
          `live toggle to no-preference must load ${chunkPath}`
        ).toBe(true);
      }

      expect(errors).toEqual([]);
    } finally {
      await noPrefCtx.close();
      await reducedCtx.close();
    }
  });
});
