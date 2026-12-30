import fs from 'node:fs';
import { expect, type Page } from '@playwright/test';

export const model = '**/models/portfolio/macbook-pro.glb';

export function preview(page: Page, slug = 'hybrid-graphrag-agent-platform') {
  const stage = page.locator('#projects [data-project-slug="' + slug + '"] [data-preview-state]');
  return {
    stage,
    center: () => stage.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' })),
    ready: () => expect(stage).toHaveAttribute('data-preview-state', 'ready'),
    poster: async () => {
      await expect(stage).toHaveAttribute('data-preview-state', 'poster');
      await expect(stage.locator('canvas')).toHaveCount(0);
      await expect(stage.locator('img')).toBeVisible();
    },
  };
}

export function deviceRequests(page: Page) {
  const manifest: Record<string, { files: string[] }> =
    JSON.parse(fs.readFileSync('.next/react-loadable-manifest.json', 'utf8'));
  const files = (suffix: string) => Object.entries(manifest)
    .filter(([key]) => key.endsWith(suffix))
    .flatMap(([, entry]) => entry.files);
  const hero = files('hero-sphere-canvas');
  const chunks = files('devices/device-scene').filter(file => !hero.includes(file));
  expect(chunks.length).toBeGreaterThan(0);
  const requested = new Set<string>();
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (/\/models\/|\/images\/devices\/|draco_|\.wasm$/.test(path) ||
        chunks.some(chunk => path.endsWith('/' + chunk))) requested.add(path);
  });
  return { chunks, requested };
}

type Probe = { frames: number; frameTimes: number[]; contexts: Set<WebGL2RenderingContext> };
declare global {
  interface Window {
    previewProbe: Probe;
  }
}

// Observe real draws and keep references to contexts even after DOM removal.
// Observe the project under test independently of the Hero and adjacent cards.
export async function watchDevice(page: Page, selector = '[data-project-slug="hybrid-graphrag-agent-platform"]') {
  await page.addInitScript(scope => {
    const probe: Probe = { frames: 0, frameTimes: [], contexts: new Set<WebGL2RenderingContext>() };
    window.previewProbe = probe;
    const original = WebGL2RenderingContext.prototype.drawElements;
    let previous = -1;
    WebGL2RenderingContext.prototype.drawElements = function (...args) {
      const canvas = this.canvas;
      if (canvas instanceof HTMLCanvasElement && canvas.closest(scope + ' [data-preview-state]')) {
        probe.contexts.add(this);
        const time = Number(document.timeline.currentTime);
        if (time !== previous) {
          probe.frames++;
          probe.frameTimes.push(time);
        }
        previous = time;
      }
      return original.apply(this, args);
    };
  }, selector);
  return () => page.evaluate(() => {
    const { frames, contexts } = window.previewProbe;
    return { frames, total: contexts.size, alive: [...contexts].filter(gl => !gl.isContextLost()).length };
  });
}
