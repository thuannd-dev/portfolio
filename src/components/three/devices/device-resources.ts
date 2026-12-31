interface InFlight {
  promise: Promise<ArrayBuffer>;
  controller: AbortController;
  waiters: number;
}

function abortError(signal: AbortSignal) {
  if (signal.reason instanceof Error) return signal.reason;
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  return err;
}

// Keep at most two validated models (FIFO eviction by remember() order; read()
// does not reorder entries). Deduplicate concurrent in-flight fetches per URL
// without caching unvalidated responses before remember() is called.
export function createModelCache() {
  const models = new Map<string, ArrayBuffer>();
  const pending = new Map<string, InFlight>();

  return {
    async read(url: string, signal: AbortSignal) {
      signal.throwIfAborted();
      const cached = models.get(url);
      if (cached) return cached.slice(0);

      let entry = pending.get(url);
      if (!entry) {
        const controller = new AbortController();
        const promise = fetch(url, { signal: controller.signal }).then(response => {
          if (!response.ok) throw new Error('Model unavailable');
          return response.arrayBuffer();
        });
        entry = { promise, controller, waiters: 0 };
        pending.set(url, entry);
        const current = entry;
        const cleanup = () => {
          if (pending.get(url) === current) pending.delete(url);
        };
        // Handle both fulfillment and rejection so an aborted or failed shared
        // fetch never triggers an unhandledRejection in Node or the browser.
        void promise.then(cleanup, cleanup);
      }

      entry.waiters += 1;
      const current = entry;
      return new Promise<ArrayBuffer>((resolve, reject) => {
        const onAbort = () => {
          current.waiters -= 1;
          if (current.waiters === 0) {
            if (pending.get(url) === current) pending.delete(url);
            current.controller.abort();
          }
          reject(abortError(signal));
        };
        signal.addEventListener('abort', onAbort, { once: true });
        current.promise.then(
          bytes => {
            signal.removeEventListener('abort', onAbort);
            if (signal.aborted) return;
            current.waiters -= 1;
            resolve(bytes.slice(0));
          },
          error => {
            signal.removeEventListener('abort', onAbort);
            if (signal.aborted) return;
            current.waiters -= 1;
            reject(error);
          }
        );
      });
    },
    remember(url: string, bytes: ArrayBuffer) {
      models.delete(url);
      models.set(url, bytes);
      if (models.size > 2) models.delete(models.keys().next().value!);
    },
  };
}

export type PreviewPoolLimit = 2 | 3;

interface Candidate {
  order: number;
  eligible: boolean;
  visible: boolean;
  granted: boolean;
  change: (granted: boolean) => void;
}

export interface PreviewPool {
  (change: Candidate['change']): (eligible: boolean, visible: boolean) => void;
  setLimit: (next: PreviewPoolLimit) => void;
  getLimit: () => PreviewPoolLimit;
  getGrantedCount: () => number;
  batch: (fn: () => void) => void;
  rebalance: () => void;
}

// Reserve before importing Three. Revoke before granting, keep the current owner
// on ties, break remaining ties stably by registration order, and re-reconcile
// cleanly if any callback mutates pool state synchronously.
export function createPreviewPool(initialLimit: PreviewPoolLimit = 2): PreviewPool {
  let limit: PreviewPoolLimit = initialLimit === 3 ? 3 : 2;
  let nextOrder = 0;
  let batchDepth = 0;
  let reconciling = false;
  let dirty = false;

  const candidates = new Set<Candidate>();
  const activeGranted = new Set<Candidate>();

  function rebalance() {
    if (batchDepth > 0 || reconciling) {
      dirty = true;
      return;
    }

    reconciling = true;
    try {
      do {
        dirty = false;
        const ranked = [...candidates].sort(
          (a, b) =>
            Number(b.visible) - Number(a.visible) ||
            Number(b.granted) - Number(a.granted) ||
            a.order - b.order
        );
        const winners = ranked.slice(0, limit);
        const winnerSet = new Set(winners);

        // Union of previously granted cards (including any removed in a batch)
        // and current candidates: revoke every loser before granting any winner.
        const toRevoke: Candidate[] = [];
        for (const item of activeGranted) {
          if (!winnerSet.has(item)) toRevoke.push(item);
        }
        toRevoke.sort((a, b) => a.order - b.order);

        for (const item of toRevoke) {
          if (!item.granted) continue;
          item.granted = false;
          activeGranted.delete(item);
          item.change(false);
          if (dirty) break;
        }
        if (dirty) continue;

        for (const item of winners) {
          if (dirty) break;
          if (item.granted) continue;
          if (!candidates.has(item) || activeGranted.size >= limit) {
            dirty = true;
            break;
          }
          item.granted = true;
          activeGranted.add(item);
          item.change(true);
          if (dirty) break;
        }
      } while (dirty);
    } finally {
      reconciling = false;
    }
  }

  function register(change: Candidate['change']) {
    const card: Candidate = {
      order: ++nextOrder,
      eligible: false,
      visible: false,
      granted: false,
      change,
    };

    return (eligible: boolean, visible: boolean) => {
      const nextVisible = eligible && visible;
      if (eligible === card.eligible && nextVisible === card.visible) return;
      card.eligible = eligible;
      card.visible = nextVisible;
      if (eligible) candidates.add(card);
      else candidates.delete(card);
      rebalance();
    };
  }

  function setLimit(next: PreviewPoolLimit) {
    const normalized: PreviewPoolLimit = next === 3 ? 3 : 2;
    if (normalized === limit) return;
    limit = normalized;
    rebalance();
  }

  function batch(fn: () => void) {
    batchDepth += 1;
    try {
      fn();
    } finally {
      batchDepth -= 1;
      if (batchDepth === 0 && dirty) rebalance();
    }
  }

  return Object.assign(register, {
    setLimit,
    getLimit: () => limit,
    getGrantedCount: () => activeGranted.size,
    batch,
    rebalance,
  });
}

export const registerPreview = createPreviewPool();
export const modelCache = createModelCache();
