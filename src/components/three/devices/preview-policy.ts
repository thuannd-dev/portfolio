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
}

export interface ContextLike {
  isContextLost: () => boolean;
  canvas?: EventTarget | null;
}

export interface ContextSlotReservation {
  readonly id: number;
  isValid: () => boolean;
  claim: (ctx: ContextLike) => boolean;
  release: () => void;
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
  interface ReservationRecord {
    id: number;
    signal: AbortSignal;
    claimed: boolean;
    released: boolean;
    invalidated: boolean;
    onAbort: () => void;
    handle: ContextSlotReservation;
  }

  interface SlotWaiter {
    signal: AbortSignal;
    resolve: (reservation: ContextSlotReservation | null) => void;
    cleanup: () => void;
  }

  const subscribers = new Set<PreviewRuntimeSubscriber>();
  const activeContexts = new Set<ContextLike>();
  const drainingContexts = new Set<ContextLike>();
  const reservedSlots = new Set<ReservationRecord>();
  const slotWaiters = new Set<SlotWaiter>();

  let mediaQuery: MediaQueryLike | null = null;
  let mode: PreviewMode = 'economy';
  let forcedEconomy = false;
  let sessionRefs = 0;
  let nextReservationId = 0;

  function totalUsed() {
    return activeContexts.size + drainingContexts.size + reservedSlots.size;
  }

  function pruneContexts() {
    for (const ctx of activeContexts) {
      if (ctx.isContextLost()) activeContexts.delete(ctx);
    }
    for (const ctx of drainingContexts) {
      if (ctx.isContextLost()) drainingContexts.delete(ctx);
    }
  }

  function trackDraining(ctx: ContextLike, expectedAsyncLoss: boolean) {
    activeContexts.delete(ctx);
    if (expectedAsyncLoss && !ctx.isContextLost()) {
      const alreadyTracked = drainingContexts.has(ctx);
      drainingContexts.add(ctx);
      const canvas = ctx.canvas;
      if (!alreadyTracked && canvas && typeof canvas.addEventListener === 'function') {
        const onLost = () => {
          drainingContexts.delete(ctx);
          wakeWaiters();
        };
        canvas.addEventListener('webglcontextlost', onLost, { once: true });
      }
    } else {
      drainingContexts.delete(ctx);
    }
  }

  // Enforce Downgrade Convergence on unclaimed reservations (LIFO).
  // Existing draining contexts are allowed to finish draining while blocking new allocations.
  function reconcileReservations() {
    pruneContexts();
    const limit = pool.getLimit();
    if (totalUsed() <= limit || reservedSlots.size === 0) return;
    const list = [...reservedSlots];
    for (let i = list.length - 1; i >= 0 && totalUsed() > limit; i--) {
      const rec = list[i];
      rec.invalidated = true;
      rec.signal.removeEventListener('abort', rec.onAbort);
      reservedSlots.delete(rec);
    }
  }

  function createReservation(signal: AbortSignal): ContextSlotReservation {
    const rec: ReservationRecord = {
      id: ++nextReservationId,
      signal,
      claimed: false,
      released: false,
      invalidated: false,
      onAbort: () => {},
      handle: null as unknown as ContextSlotReservation,
    };

    const release = () => {
      if (rec.released || rec.claimed) return;
      rec.released = true;
      rec.signal.removeEventListener('abort', rec.onAbort);
      const removed = reservedSlots.delete(rec);
      if (removed) wakeWaiters();
    };

    const isValid = () => {
      reconcileReservations();
      return (
        !rec.released &&
        !rec.claimed &&
        !rec.invalidated &&
        !rec.signal.aborted &&
        reservedSlots.has(rec)
      );
    };

    const claim = (ctx: ContextLike) => {
      if (!isValid()) return false;
      rec.claimed = true;
      rec.signal.removeEventListener('abort', rec.onAbort);
      reservedSlots.delete(rec);
      drainingContexts.delete(ctx);
      activeContexts.add(ctx);
      return true;
    };

    rec.onAbort = release;
    rec.handle = { id: rec.id, isValid, claim, release };
    reservedSlots.add(rec);
    signal.addEventListener('abort', rec.onAbort, { once: true });
    return rec.handle;
  }

  function wakeWaiters() {
    reconcileReservations();
    const limit = pool.getLimit();
    // Strict Admission Law: only wake as many FIFO waiters as free slots exist.
    while (slotWaiters.size > 0 && totalUsed() < limit) {
      const waiter = slotWaiters.values().next().value!;
      waiter.cleanup();
      if (waiter.signal.aborted) {
        waiter.resolve(null);
        continue;
      }
      const reservation = createReservation(waiter.signal);
      waiter.resolve(reservation);
    }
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
    reconcileReservations();
    for (const sub of [...subscribers]) sub.syncDevice();
    wakeWaiters();
  }

  function onMediaChange() {
    applyMode(resolveCurrentMode());
  }

  function retainSession() {
    sessionRefs += 1;
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      sessionRefs = Math.max(0, sessionRefs - 1);
      if (sessionRefs === 0) {
        forcedEconomy = false;
        if (subscribers.size > 0) {
          applyMode(resolveCurrentMode());
        } else {
          mode = 'economy';
          pool.setLimit(2);
          reconcileReservations();
        }
      }
    };
  }

  function subscribe(subscriber: PreviewRuntimeSubscriber) {
    if (subscribers.size === 0) {
      if (sessionRefs === 0) forcedEconomy = false;
      const matcher =
        env.matchMedia ??
        (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
          ? (q: string) => window.matchMedia(q)
          : null);
      mediaQuery = matcher ? matcher(DESKTOP_RETENTION_MEDIA) : null;
      mediaQuery?.addEventListener('change', onMediaChange);
      mode = resolveCurrentMode();
      pool.setLimit(mode === 'desktop' ? 3 : 2);
      reconcileReservations();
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
        if (sessionRefs === 0) forcedEconomy = false;
        mode = 'economy';
        pool.setLimit(2);
        reconcileReservations();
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
    trackDraining(ctx, expectedAsyncLoss);
    wakeWaiters();
  }

  // Atomic cleanup for a context created right when reservation.claim() fails:
  // track it as draining BEFORE releasing the reservation so totalUsed() never dips falsely.
  function abandonContext(
    ctx: ContextLike,
    expectedAsyncLoss: boolean,
    reservation?: ContextSlotReservation
  ) {
    trackDraining(ctx, expectedAsyncLoss);
    reservation?.release();
    wakeWaiters();
  }

  function acquireContextSlot(signal: AbortSignal): Promise<ContextSlotReservation | null> {
    if (signal.aborted) return Promise.resolve(null);
    reconcileReservations();
    if (slotWaiters.size === 0 && totalUsed() < pool.getLimit()) {
      return Promise.resolve(createReservation(signal));
    }

    return new Promise<ContextSlotReservation | null>((resolve) => {
      let settled = false;
      const cleanup = () => {
        if (settled) return;
        settled = true;
        slotWaiters.delete(waiter);
        signal.removeEventListener('abort', onAbort);
      };
      const onAbort = () => {
        if (settled) return;
        cleanup();
        resolve(null);
      };
      const waiter: SlotWaiter = { signal, resolve, cleanup };
      slotWaiters.add(waiter);
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  return {
    pool,
    retainSession,
    subscribe,
    getMode: () => mode,
    isEconomyLocked: () => forcedEconomy,
    getLimit: () => pool.getLimit(),
    getGrantedCount: () => pool.getGrantedCount(),
    getActiveContextCount: () => {
      pruneContexts();
      return activeContexts.size;
    },
    getDrainingContextCount: () => {
      pruneContexts();
      return drainingContexts.size;
    },
    getReservedSlotCount: () => {
      reconcileReservations();
      return reservedSlots.size;
    },
    getLiveContextCount: () => {
      pruneContexts();
      return activeContexts.size + drainingContexts.size;
    },
    getTotalBudgetUsage: () => {
      reconcileReservations();
      return totalUsed();
    },
    refreshMode,
    lockEconomy,
    registerContext,
    releaseContext,
    abandonContext,
    acquireContextSlot,
  };
}
