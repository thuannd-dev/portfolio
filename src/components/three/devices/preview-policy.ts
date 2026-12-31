export type PreviewMode = 'desktop' | 'economy';
export type PreviewBuildMode = 'auto' | 'economy';
export type PreviewPoolLimit = 2 | 3;

export const DESKTOP_RETENTION_MEDIA = '(min-width: 1024px) and (hover: hover) and (pointer: fine)';
export const MIN_DESKTOP_DEVICE_MEMORY_GIB = 4;
export const MIN_DESKTOP_HARDWARE_CONCURRENCY = 4;

// Read directly so Next.js statically inlines the build-time mode into the client bundle.
const BUILD_PREVIEW_MODE_RAW = process.env.NEXT_PUBLIC_PROJECT_PREVIEW_MODE;

export interface ParsedBuildPreviewMode {
  mode: PreviewBuildMode;
  valid: boolean;
  raw: string;
}

export function parseBuildPreviewMode(raw: string | undefined): ParsedBuildPreviewMode {
  const normalized = raw?.trim() ?? '';
  if (normalized === '' || normalized === 'auto') {
    return { mode: 'auto', valid: true, raw: normalized };
  }
  if (normalized === 'economy') {
    return { mode: 'economy', valid: true, raw: normalized };
  }
  return { mode: 'economy', valid: false, raw: normalized };
}

export function readBuildPreviewMode(): ParsedBuildPreviewMode {
  return parseBuildPreviewMode(BUILD_PREVIEW_MODE_RAW);
}

export interface PreviewPolicyInput {
  buildMode?: string;
  desktopMedia: boolean;
  deviceMemory?: number;
  hardwareConcurrency?: number;
  forcedEconomy?: boolean;
}

function isValidHardwareMetric(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function resolvePreviewMode(input: PreviewPolicyInput): PreviewMode {
  if (input.forcedEconomy) return 'economy';

  const rawBuildMode = input.buildMode === undefined ? BUILD_PREVIEW_MODE_RAW : input.buildMode;
  const parsed = parseBuildPreviewMode(rawBuildMode);
  if (parsed.mode !== 'auto') return 'economy';

  if (!input.desktopMedia) return 'economy';

  if (
    isValidHardwareMetric(input.deviceMemory) &&
    input.deviceMemory < MIN_DESKTOP_DEVICE_MEMORY_GIB
  ) {
    return 'economy';
  }

  if (
    isValidHardwareMetric(input.hardwareConcurrency) &&
    input.hardwareConcurrency < MIN_DESKTOP_HARDWARE_CONCURRENCY
  ) {
    return 'economy';
  }

  return 'desktop';
}

export interface MediaQueryLike {
  matches: boolean;
  addEventListener: (type: 'change', listener: () => void) => void;
  removeEventListener: (type: 'change', listener: () => void) => void;
}

export interface PreviewPoolLike {
  (change: (granted: boolean) => void): (eligible: boolean, visible: boolean) => void;
  setLimit: (next: PreviewPoolLimit) => void;
  getLimit: () => PreviewPoolLimit;
  getGrantedCount: () => number;
  batch: (fn: () => void) => void;
  rebalance: () => void;
}

export interface PreviewRuntimeSubscriber {
  updateEligibility: () => void;
  syncDevice: () => void;
}

export interface PreviewCoordinatorEnvironment {
  buildMode?: string;
  matchMedia?: (query: string) => MediaQueryLike;
  getHardware?: () => { deviceMemory?: number; hardwareConcurrency?: number };
  drainWaitMs?: number;
}

interface ContextLike {
  isContextLost: () => boolean;
  canvas?: EventTarget | null;
}

function defaultGetHardware() {
  if (typeof navigator === 'undefined') return {};
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
  };
}

export function createPreviewCoordinator(
  pool: PreviewPoolLike,
  env: PreviewCoordinatorEnvironment = {}
) {
  const drainWaitMs = env.drainWaitMs ?? 250;
  const subscribers = new Set<PreviewRuntimeSubscriber>();
  const activeContexts = new Set<ContextLike>();
  const drainingContexts = new Set<ContextLike>();
  const slotWaiters = new Set<() => void>();

  let mediaQuery: MediaQueryLike | null = null;
  let mode: PreviewMode = 'economy';
  let forcedEconomy = false;

  function pruneContexts() {
    for (const ctx of activeContexts) {
      if (ctx.isContextLost()) activeContexts.delete(ctx);
    }
    for (const ctx of drainingContexts) {
      if (ctx.isContextLost()) drainingContexts.delete(ctx);
    }
  }

  function wakeWaiters() {
    if (slotWaiters.size === 0) return;
    for (const wake of [...slotWaiters]) wake();
  }

  function resolveCurrentMode(): PreviewMode {
    const hardware = (env.getHardware ?? defaultGetHardware)();
    const desktopMedia = mediaQuery ? mediaQuery.matches : false;
    return resolvePreviewMode({
      buildMode: env.buildMode,
      desktopMedia,
      deviceMemory: hardware.deviceMemory,
      hardwareConcurrency: hardware.hardwareConcurrency,
      forcedEconomy,
    });
  }

  function applyMode(nextMode: PreviewMode, forceBatch = false) {
    if (nextMode === mode && !forceBatch) return;
    mode = nextMode;
    const nextLimit: PreviewPoolLimit = mode === 'desktop' ? 3 : 2;
    pool.batch(() => {
      pool.setLimit(nextLimit);
      for (const sub of [...subscribers]) sub.updateEligibility();
    });
    for (const sub of [...subscribers]) sub.syncDevice();
    wakeWaiters();
  }

  function onMediaChange() {
    applyMode(resolveCurrentMode());
  }

  function subscribe(subscriber: PreviewRuntimeSubscriber) {
    if (subscribers.size === 0) {
      forcedEconomy = false;
      const matcher =
        env.matchMedia ??
        (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
          ? (q: string) => window.matchMedia(q)
          : null);
      mediaQuery = matcher ? matcher(DESKTOP_RETENTION_MEDIA) : null;
      mediaQuery?.addEventListener('change', onMediaChange);
      mode = resolveCurrentMode();
      pool.setLimit(mode === 'desktop' ? 3 : 2);
    }

    subscribers.add(subscriber);

    let active = true;
    return () => {
      if (!active) return;
      active = false;
      if (!subscribers.delete(subscriber)) return;
      if (subscribers.size === 0) {
        mediaQuery?.removeEventListener('change', onMediaChange);
        mediaQuery = null;
        forcedEconomy = false;
        mode = 'economy';
        pool.setLimit(2);
      }
    };
  }

  function refreshMode() {
    if (subscribers.size === 0) return mode;
    const next = resolveCurrentMode();
    applyMode(next);
    return mode;
  }

  function lockEconomy() {
    if (forcedEconomy && mode === 'economy') return;
    forcedEconomy = true;
    applyMode('economy', true);
  }

  function registerContext(ctx: ContextLike) {
    pruneContexts();
    drainingContexts.delete(ctx);
    activeContexts.add(ctx);
  }

  function releaseContext(ctx: ContextLike, expectedAsyncLoss: boolean) {
    activeContexts.delete(ctx);
    if (expectedAsyncLoss && !ctx.isContextLost()) {
      drainingContexts.add(ctx);
      const canvas = ctx.canvas;
      if (canvas && typeof canvas.addEventListener === 'function') {
        const onLost = () => {
          drainingContexts.delete(ctx);
          wakeWaiters();
        };
        canvas.addEventListener('webglcontextlost', onLost, { once: true });
      }
    } else {
      drainingContexts.delete(ctx);
    }
    pruneContexts();
    wakeWaiters();
  }

  async function waitForContextSlot(signal: AbortSignal): Promise<boolean> {
    if (signal.aborted) return false;
    pruneContexts();
    if (activeContexts.size + drainingContexts.size < pool.getLimit()) return true;
    if (drainingContexts.size === 0) return false;

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        slotWaiters.delete(check);
        clearTimeout(timer);
        signal.removeEventListener('abort', onAbort);
        resolve(ok);
      };
      const check = () => {
        pruneContexts();
        if (signal.aborted) return finish(false);
        if (activeContexts.size + drainingContexts.size < pool.getLimit()) finish(true);
      };
      const onAbort = () => finish(false);
      const timer = setTimeout(() => {
        pruneContexts();
        finish(!signal.aborted && activeContexts.size + drainingContexts.size < pool.getLimit());
      }, drainWaitMs);
      slotWaiters.add(check);
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  return {
    pool,
    subscribe,
    getMode: () => mode,
    isEconomyLocked: () => forcedEconomy,
    getLimit: () => pool.getLimit(),
    getGrantedCount: () => pool.getGrantedCount(),
    getLiveContextCount: () => {
      pruneContexts();
      return activeContexts.size + drainingContexts.size;
    },
    refreshMode,
    lockEconomy,
    registerContext,
    releaseContext,
    waitForContextSlot,
  };
}
