import { expect, type Locator, type Page } from '@playwright/test';
import sharp from 'sharp';
import { deviceRequests } from '../../e2e/helpers/project-preview';

export const PROJECT_3D_SLUGS = [
  'hybrid-graphrag-agent-platform',
  'glasses-ecommerce',
  'reactivities',
] as const;

export type Project3DSlug = (typeof PROJECT_3D_SLUGS)[number];

export interface ElementBoxSnapshot {
  opacity: number;
  visibility: string;
  display: string;
  width: number;
  height: number;
  top: number;
  bottom: number;
}

export interface ReturnFrameSample {
  t: number;
  phase: 'before-scroll' | 'after-scroll' | 'raf';
  stage: string | null;
  canvasId: number | null;
  contextId: number | null;
  alive: boolean;
  projectCanvases: number;
  liveProjectContexts: number;
  poster: ElementBoxSnapshot | null;
  device: ElementBoxSnapshot | null;
  loader: ElementBoxSnapshot | null;
  canvas: ElementBoxSnapshot | null;
}

export interface ProbeSnapshot {
  liveProjectContexts: number;
  totalProjectContextsCreated: number;
  peakLiveProjectContexts: number;
  liveHeroContexts: number;
  totalHeroContextsCreated: number;
  projectCanvasesInDom: number;
  contextsBySlug: Record<
    string,
    {
      contextId: number;
      canvasId: number;
      lost: boolean;
      lostEventSeen: boolean;
      drawCalls: number;
      frames: number;
      createdAt: number;
      texturesCreated: number;
      texturesDeleted: number;
      fbosCreated: number;
      fbosDeleted: number;
    }[]
  >;
  stageMutations: { slug: string; from: string | null; to: string | null; t: number }[];
  canvasMutations: { slug: string; kind: 'added' | 'removed'; canvasId: number | null; t: number }[];
}

export interface RequestLogEntry {
  url: string;
  pathname: string;
  category: 'chunk' | 'glb' | 'phone-screen' | 'draco-wasm' | 'poster' | 'other';
}

export async function installRetentionProbe(page: Page) {
  const { chunks } = deviceRequests(page);
  const requests: RequestLogEntry[] = [];
  const pageErrors: string[] = [];
  const webglErrors: string[] = [];
  const unhandledRejections: string[] = [];

  page.on('request', (req) => {
    const parsed = new URL(req.url());
    const pathname = parsed.pathname;
    let category: RequestLogEntry['category'] = 'other';
    if (chunks.some((file) => pathname.endsWith('/' + file))) category = 'chunk';
    else if (pathname.endsWith('.glb')) category = 'glb';
    else if (pathname.includes('/images/devices/')) category = 'phone-screen';
    else if (/draco_|\.wasm$/.test(pathname)) category = 'draco-wasm';
    else if (pathname.includes('/_next/image') || pathname.startsWith('/images/')) category = 'poster';
    if (category !== 'other') requests.push({ url: req.url(), pathname, category });
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (/GL_INVALID|INVALID_VALUE|THREE\.WebGLProgram|WebGL:.*error/i.test(msg.text())) {
      webglErrors.push(msg.text());
    }
  });

  await page.addInitScript(() => {
    type ContextMeta = {
      contextId: number;
      canvasId: number;
      slug: string;
      ctx: WebGL2RenderingContext;
      lostEventSeen: boolean;
      drawCalls: number;
      frames: number;
      lastFrameTime: number;
      createdAt: number;
      textures: Set<WebGLTexture>;
      fbos: Set<WebGLFramebuffer>;
      texturesCreated: number;
      texturesDeleted: number;
      fbosCreated: number;
      fbosDeleted: number;
    };

    const canvasIds = new WeakMap<HTMLCanvasElement, number>();
    const contextIds = new WeakMap<WebGL2RenderingContext, number>();
    const canvasToContext = new WeakMap<HTMLCanvasElement, WebGL2RenderingContext>();
    const contextMeta = new WeakMap<WebGL2RenderingContext, ContextMeta>();
    const projectContexts = new Set<WebGL2RenderingContext>();
    const heroContexts = new Set<WebGL2RenderingContext>();
    const stageMutations: { slug: string; from: string | null; to: string | null; t: number }[] = [];
    const canvasMutations: { slug: string; kind: 'added' | 'removed'; canvasId: number | null; t: number }[] = [];
    const rejections: string[] = [];

    let nextCanvasId = 0;
    let nextContextId = 0;
    let peakLiveProjectContexts = 0;

    window.addEventListener('unhandledrejection', (event) => {
      rejections.push(String(event.reason));
    });

    function getCanvasId(canvas: HTMLCanvasElement) {
      let id = canvasIds.get(canvas);
      if (!id) {
        id = ++nextCanvasId;
        canvasIds.set(canvas, id);
      }
      return id;
    }

    function countLive(set: Set<WebGL2RenderingContext>) {
      let live = 0;
      for (const gl of set) {
        if (!gl.isContextLost()) live += 1;
      }
      return live;
    }

    const origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...rest: unknown[]
    ) {
      const result = Reflect.apply(origGetContext, this, [type, ...rest]);
      if (type === 'webgl2' && result instanceof WebGL2RenderingContext) {
        const projectStage = this.closest('#projects [data-preview-state]');
        const heroSection = this.closest('#intro');
        const cId = getCanvasId(this);
        canvasToContext.set(this, result);

        if (projectStage && !contextIds.has(result)) {
          const slug =
            projectStage.closest('article[data-project-slug]')?.getAttribute('data-project-slug') ??
            'unknown';
          const ctxId = ++nextContextId;
          contextIds.set(result, ctxId);
          projectContexts.add(result);
          const meta: ContextMeta = {
            contextId: ctxId,
            canvasId: cId,
            slug,
            ctx: result,
            lostEventSeen: false,
            drawCalls: 0,
            frames: 0,
            lastFrameTime: -1,
            createdAt: Math.round(performance.now()),
            textures: new Set(),
            fbos: new Set(),
            texturesCreated: 0,
            texturesDeleted: 0,
            fbosCreated: 0,
            fbosDeleted: 0,
          };
          contextMeta.set(result, meta);
          this.addEventListener('webglcontextlost', () => {
            meta.lostEventSeen = true;
          });
          const liveNow = countLive(projectContexts);
          if (liveNow > peakLiveProjectContexts) peakLiveProjectContexts = liveNow;
        } else if (heroSection && !heroContexts.has(result)) {
          heroContexts.add(result);
        }
      }
      return result;
    } as typeof HTMLCanvasElement.prototype.getContext;

    const proto = WebGL2RenderingContext.prototype;

    function recordDraw(gl: WebGL2RenderingContext) {
      const meta = contextMeta.get(gl);
      if (!meta) return;
      meta.drawCalls += 1;
      const now = Number(document.timeline.currentTime ?? performance.now());
      if (now !== meta.lastFrameTime) {
        meta.frames += 1;
        meta.lastFrameTime = now;
      }
    }

    const origDrawElements = proto.drawElements;
    proto.drawElements = function (...args) {
      recordDraw(this);
      return Reflect.apply(origDrawElements, this, args);
    };

    const origDrawArrays = proto.drawArrays;
    proto.drawArrays = function (...args) {
      recordDraw(this);
      return Reflect.apply(origDrawArrays, this, args);
    };

    const origCreateTex = proto.createTexture;
    proto.createTexture = function (...args) {
      const tex = Reflect.apply(origCreateTex, this, args);
      const meta = contextMeta.get(this);
      if (tex && meta) {
        meta.textures.add(tex);
        meta.texturesCreated += 1;
      }
      return tex;
    };

    const origDeleteTex = proto.deleteTexture;
    proto.deleteTexture = function (tex) {
      const meta = contextMeta.get(this);
      if (tex && meta && meta.textures.delete(tex)) {
        meta.texturesDeleted += 1;
      }
      return Reflect.apply(origDeleteTex, this, [tex]);
    };

    const origCreateFbo = proto.createFramebuffer;
    proto.createFramebuffer = function (...args) {
      const fbo = Reflect.apply(origCreateFbo, this, args);
      const meta = contextMeta.get(this);
      if (fbo && meta) {
        meta.fbos.add(fbo);
        meta.fbosCreated += 1;
      }
      return fbo;
    };

    const origDeleteFbo = proto.deleteFramebuffer;
    proto.deleteFramebuffer = function (fbo) {
      const meta = contextMeta.get(this);
      if (fbo && meta && meta.fbos.delete(fbo)) {
        meta.fbosDeleted += 1;
      }
      return Reflect.apply(origDeleteFbo, this, [fbo]);
    };

    function installDomObserver() {
      const root = document.getElementById('projects');
      if (!root) return false;
      const mo = new MutationObserver((records) => {
        const t = Math.round(performance.now());
        for (const rec of records) {
          if (rec.type === 'attributes' && rec.target instanceof HTMLElement) {
            const slug =
              rec.target.closest('article[data-project-slug]')?.getAttribute('data-project-slug') ??
              'unknown';
            stageMutations.push({
              slug,
              from: rec.oldValue,
              to: rec.target.getAttribute('data-preview-state'),
              t,
            });
          } else if (rec.type === 'childList') {
            const host = rec.target instanceof Element ? rec.target : null;
            const slug =
              host?.closest('article[data-project-slug]')?.getAttribute('data-project-slug') ??
              'unknown';
            for (const node of rec.addedNodes) {
              if (node instanceof HTMLCanvasElement) {
                canvasMutations.push({ slug, kind: 'added', canvasId: getCanvasId(node), t });
              }
            }
            for (const node of rec.removedNodes) {
              if (node instanceof HTMLCanvasElement) {
                canvasMutations.push({
                  slug,
                  kind: 'removed',
                  canvasId: canvasIds.get(node) ?? null,
                  t,
                });
              }
            }
          }
        }
      });
      mo.observe(root, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeOldValue: true,
        attributeFilter: ['data-preview-state'],
      });
      return true;
    }

    if (!installDomObserver()) {
      document.addEventListener(
        'DOMContentLoaded',
        () => {
          installDomObserver();
        },
        { once: true }
      );
    }

    function readBox(el: Element | null) {
      if (!el) return null;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        opacity: Number(cs.opacity),
        visibility: cs.visibility,
        display: cs.display,
        width: Math.round(r.width),
        height: Math.round(r.height),
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
      };
    }

    function readCardFrame(slug: string, phase: 'before-scroll' | 'after-scroll' | 'raf', t: number) {
      const stage = document.querySelector<HTMLElement>(
        `#projects article[data-project-slug="${slug}"] [data-preview-state]`
      );
      if (!stage) {
        return {
          t,
          phase,
          stage: null,
          canvasId: null,
          contextId: null,
          alive: false,
          projectCanvases: document.querySelectorAll('#projects canvas').length,
          liveProjectContexts: countLive(projectContexts),
          poster: null,
          device: null,
          loader: null,
          canvas: null,
        };
      }
      const canvas = stage.querySelector('canvas');
      const gl = canvas ? canvasToContext.get(canvas) : undefined;
      return {
        t,
        phase,
        stage: stage.getAttribute('data-preview-state'),
        canvasId: canvas ? (canvasIds.get(canvas) ?? null) : null,
        contextId: gl ? (contextIds.get(gl) ?? null) : null,
        alive: Boolean(gl && !gl.isContextLost()),
        projectCanvases: document.querySelectorAll('#projects canvas').length,
        liveProjectContexts: countLive(projectContexts),
        poster: readBox(stage.querySelector(':scope > div:has(img)')),
        device: readBox(stage.querySelector(':scope > [class*="device"]')),
        loader: readBox(stage.querySelector(':scope > [class*="loader"]')),
        canvas: readBox(canvas),
      };
    }

    (window as unknown as Record<string, unknown>).__retentionProbe = {
      snapshot() {
        const contextsBySlug: Record<string, unknown[]> = {};
        for (const gl of projectContexts) {
          const meta = contextMeta.get(gl);
          if (!meta) continue;
          const list = (contextsBySlug[meta.slug] ??= []);
          list.push({
            contextId: meta.contextId,
            canvasId: meta.canvasId,
            lost: gl.isContextLost(),
            lostEventSeen: meta.lostEventSeen,
            drawCalls: meta.drawCalls,
            frames: meta.frames,
            createdAt: meta.createdAt,
            texturesCreated: meta.texturesCreated,
            texturesDeleted: meta.texturesDeleted,
            fbosCreated: meta.fbosCreated,
            fbosDeleted: meta.fbosDeleted,
          });
        }
        return {
          liveProjectContexts: countLive(projectContexts),
          totalProjectContextsCreated: projectContexts.size,
          peakLiveProjectContexts,
          liveHeroContexts: countLive(heroContexts),
          totalHeroContextsCreated: heroContexts.size,
          projectCanvasesInDom: document.querySelectorAll('#projects canvas').length,
          contextsBySlug,
          stageMutations: stageMutations.slice(),
          canvasMutations: canvasMutations.slice(),
        };
      },
      readCardFrame,
      readRejections: () => rejections.slice(),
      clearMutations() {
        stageMutations.length = 0;
        canvasMutations.length = 0;
      },
      forceContextLoss(slug: string) {
        for (const gl of projectContexts) {
          const meta = contextMeta.get(gl);
          if (meta && meta.slug === slug && !gl.isContextLost()) {
            gl.getExtension('WEBGL_lose_context')?.loseContext();
            return true;
          }
        }
        return false;
      },
      cleanup() {
        projectContexts.clear();
        heroContexts.clear();
        stageMutations.length = 0;
        canvasMutations.length = 0;
      },
    };
  });

  return {
    requests,
    pageErrors,
    webglErrors,
    chunks,
    async snapshot(): Promise<ProbeSnapshot> {
      return page.evaluate(() =>
        (window as unknown as { __retentionProbe: { snapshot: () => ProbeSnapshot } }).__retentionProbe.snapshot()
      );
    },
    async clearMutations() {
      await page.evaluate(() =>
        (window as unknown as { __retentionProbe: { clearMutations: () => void } }).__retentionProbe.clearMutations()
      );
    },
    async forceContextLoss(slug: Project3DSlug): Promise<boolean> {
      return page.evaluate(
        (s) =>
          (
            window as unknown as { __retentionProbe: { forceContextLoss: (slug: string) => boolean } }
          ).__retentionProbe.forceContextLoss(s),
        slug
      );
    },
    async getUnhandledRejections(): Promise<string[]> {
      const browserRejections = await page.evaluate(() =>
        (window as unknown as { __retentionProbe: { readRejections: () => string[] } }).__retentionProbe.readRejections()
      );
      return [...unhandledRejections, ...browserRejections];
    },
    async assertZeroErrors() {
      expect(pageErrors, 'pageerror list').toEqual([]);
      expect(webglErrors, 'WebGL console errors').toEqual([]);
      expect(await this.getUnhandledRejections(), 'unhandled rejections').toEqual([]);
    },
    async cleanup() {
      await page
        .evaluate(() =>
          (window as unknown as { __retentionProbe?: { cleanup: () => void } }).__retentionProbe?.cleanup()
        )
        .catch(() => {});
    },
    async sampleReturn(slug: Project3DSlug, durationMs = 1000): Promise<ReturnFrameSample[]> {
      return page.evaluate(
        ({ targetSlug, ms }) =>
          new Promise<ReturnFrameSample[]>((resolve) => {
            const api = (
              window as unknown as {
                __retentionProbe: {
                  readCardFrame: (
                    s: string,
                    phase: 'before-scroll' | 'after-scroll' | 'raf',
                    t: number
                  ) => ReturnFrameSample;
                };
              }
            ).__retentionProbe;
            const stage = document.querySelector<HTMLElement>(
              `#projects article[data-project-slug="${targetSlug}"] [data-preview-state]`
            )!;
            const samples: ReturnFrameSample[] = [];
            const t0 = performance.now();
            samples.push(api.readCardFrame(targetSlug, 'before-scroll', 0));
            stage.scrollIntoView({ block: 'center', behavior: 'instant' });
            samples.push(api.readCardFrame(targetSlug, 'after-scroll', Math.round(performance.now() - t0)));

            function tick() {
              const elapsed = Math.round(performance.now() - t0);
              samples.push(api.readCardFrame(targetSlug, 'raf', elapsed));
              if (elapsed >= ms) resolve(samples);
              else requestAnimationFrame(tick);
            }
            requestAnimationFrame(tick);
          }),
        { targetSlug: slug, ms: durationMs }
      );
    },
    count3dRequests() {
      return requests.filter((r) => r.category === 'glb' || r.category === 'phone-screen').length;
    },
    countByPathname(pathname: string) {
      return requests.filter((r) => r.pathname === pathname).length;
    },
  };
}

export async function waitForSettled3D(page: Page, slug: Project3DSlug, settleMs = 1750) {
  const stage = page.locator(`#projects article[data-project-slug="${slug}"] [data-preview-state]`);
  await stage.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(stage).toHaveAttribute('data-preview-state', 'ready', { timeout: 15000 });
  await page.waitForFunction(
    (s) => {
      const el = document.querySelector(`#projects article[data-project-slug="${s}"] [data-preview-state]`);
      const dev = el?.querySelector(':scope > [class*="device"]');
      return Boolean(dev && Number(getComputedStyle(dev).opacity) >= 0.99);
    },
    slug,
    { timeout: 10000 }
  );
  if (settleMs > 0) await page.waitForTimeout(settleMs);
  return stage;
}

export async function assertCanvasNonBlank(canvas: Locator, minOpaquePixels = 500) {
  const shot = await canvas.screenshot({ animations: 'disabled' });
  const { data, info } = await sharp(shot).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let opaque = 0;
  let nonWhite = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    if (a > 20) {
      opaque += 1;
      if (r < 245 || g < 245 || b < 245) nonWhite += 1;
    }
  }
  expect(opaque, 'canvas must have rendered opaque pixels').toBeGreaterThan(minOpaquePixels);
  expect(nonWhite, 'canvas must not be solid white/empty').toBeGreaterThan(minOpaquePixels);
}
