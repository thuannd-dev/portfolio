// Keep only validated model bytes. Each pending request belongs to its own
// generation, so cancelling one preview never aborts a neighbour's fetch.
export function createModelCache() {
  const models = new Map<string, ArrayBuffer>();
  return {
    async read(url: string, signal: AbortSignal) {
      signal.throwIfAborted();
      const cached = models.get(url);
      if (cached) return cached.slice(0);
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error('Model unavailable');
      return response.arrayBuffer();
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
