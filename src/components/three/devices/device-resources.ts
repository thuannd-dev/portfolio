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

interface Candidate {
  visible: boolean;
  granted: boolean;
  change: (granted: boolean) => void;
}

// Reserve before importing Three. Revoke before granting, and keep the
// current owner for equal priorities to avoid churn near viewport edges.
export function createPreviewPool() {
  const candidates = new Set<Candidate>();
  return function register(change: Candidate['change']) {
    const card: Candidate = { visible: false, granted: false, change };
    return (eligible: boolean, visible: boolean) => {
      if (eligible === candidates.has(card) && visible === card.visible) return;
      card.visible = visible;
      if (eligible) candidates.add(card);
      else candidates.delete(card);

      const ranked = [...candidates].sort((a, b) =>
        Number(b.visible) - Number(a.visible) || Number(b.granted) - Number(a.granted)
      );
      const winners = ranked.slice(0, 2);
      for (const item of eligible ? ranked.slice(2) : [card]) {
        if (item.granted) {
          item.granted = false;
          item.change(false);
        }
      }
      for (const item of winners) {
        if (!item.granted) {
          item.granted = true;
          item.change(true);
        }
      }
    };
  };
}

export const registerPreview = createPreviewPool();
export const modelCache = createModelCache();
