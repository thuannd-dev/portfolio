import path from 'node:path';
import { expect, test, type Locator } from '@playwright/test';
import sharp from 'sharp';
import { preview } from '../e2e/helpers/project-preview';
import {
  measureGlassesScreens,
  measureGraphRagScreen,
  measureReactivitiesScreen,
} from '../e2e/helpers/device-screen-projection';

test.use({ viewport: { width: 1366, height: 840 }, reducedMotion: 'no-preference', colorScheme: 'dark' });

type Patch = {
  asset: string;
  box: [number, number, number, number];
};

// Mutate only the intercepted response. Never rewrite the original asset.
async function mask({ asset, box: [x, y, w, h] }: Patch) {
  const source = sharp(path.join(process.cwd(), 'public/images', asset));
  const { width, height } = await source.metadata();
  if (!width || !height) throw new Error('Missing dimensions: ' + asset);
  return source.composite([{
    input: { create: {
      width: Math.round(width * w), height: Math.round(height * h),
      channels: 4, background: '#f5f5f5',
    } },
    left: Math.round(width * x), top: Math.round(height * y),
  }]).webp({ quality: 92 }).toBuffer();
}

const graph = 'graphrag-chat-preview.png';
const feed = 'reactivities-preview.png';
const chatOk = { bright: true, menu: true, send: true };
const feedOk = { banner: true, feed: true, calendar: true };
const pairOk = { photo: true, tryOn: true, paper: true, choices: [true, true, true] };

function checkScreens<T extends object>(
  slug: string,
  measure: (canvas: Locator) => Promise<T>,
  scenarios: { name: string; expected: NoInfer<T>; patch?: Patch }[]
) {
  for (const { name, expected, patch } of scenarios) {
    test(slug + ' / ' + name, async ({ page }) => {
      let hits = 0;
      if (patch) {
        const body = await mask(patch);
        await page.route(url => decodeURIComponent(url.href).includes(patch.asset), async route => {
          hits++;
          await route.fulfill({ status: 200, contentType: 'image/webp', body });
        });
      }
      await page.goto('/', { waitUntil: 'networkidle' });
      const card = preview(page, slug);
      await card.center();
      await card.ready();
      if (patch) expect(hits).toBeGreaterThan(0);
      // Wait for the full opening, so an intermediate pose cannot count as a missing feature.
      await page.waitForTimeout(2100);
      await expect.poll(() => measure(card.stage.locator('canvas'))).toEqual(expected);
    });
  }
}

checkScreens('hybrid-graphrag-agent-platform', measureGraphRagScreen, [
  { name: 'control', expected: chatOk },
  { name: 'missing New Chat', expected: { ...chatOk, menu: false },
    patch: { asset: graph, box: [0, 0.1, 0.22, 0.26] } },
  { name: 'missing Send', expected: { ...chatOk, send: false },
    patch: { asset: graph, box: [0.75, 0.70, 0.25, 0.30] } },
]);
checkScreens('reactivities', measureReactivitiesScreen, [
  { name: 'control', expected: feedOk },
  { name: 'missing banner', expected: { ...feedOk, banner: false },
    patch: { asset: feed, box: [0, 0, 1, 0.18] } },
  { name: 'missing calendar highlight', expected: { ...feedOk, calendar: false },
    patch: { asset: feed, box: [0.65, 0.42, 0.35, 0.56] } },
]);
checkScreens('glasses-ecommerce', measureGlassesScreens, [
  { name: 'control', expected: pairOk },
  { name: 'missing Try On', expected: { ...pairOk, tryOn: false },
    patch: { asset: 'devices/glasses-product.webp', box: [0.30, 0.44, 0.45, 0.18] } },
  { name: 'missing lens choices', expected: { ...pairOk, choices: [false, false, false] },
    patch: { asset: 'devices/glasses-lenses.webp', box: [0.05, 0.54, 0.42, 0.44] } },
]);
