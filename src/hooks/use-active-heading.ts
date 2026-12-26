'use client';

import { useEffect, useState } from 'react';

interface UseActiveHeadingOptions {
  offset?: number;
  enabled?: boolean;
  fallbackFirst?: boolean;
}

/**
 * Deterministically selects the active section/heading ID based on viewport scroll position:
 * picks the last element whose top edge has crossed `offset` pixels from the top of the viewport,
 * or the final element when scrolled to the bottom of the document.
 */
export function useActiveHeading(
  ids: string[],
  { offset = 132, enabled = true, fallbackFirst = false }: UseActiveHeadingOptions = {}
): string {
  const idsKey = ids.join('|');
  const [activeId, setActiveId] = useState<string>(fallbackFirst ? (ids[0] ?? '') : '');

  useEffect(() => {
    if (!enabled) {
      setActiveId('');
      return;
    }

    const idList = idsKey ? idsKey.split('|') : [];
    if (idList.length === 0) {
      setActiveId('');
      return;
    }

    let rafId = 0;

    const computeActive = () => {
      rafId = 0;

      const elements = idList
        .map((id) => document.getElementById(id))
        .filter((el): el is HTMLElement => Boolean(el));

      if (elements.length === 0) return;

      const docEl = document.documentElement;
      const atBottom =
        window.scrollY > 40 &&
        window.scrollY + window.innerHeight >= docEl.scrollHeight - 24;

      if (atBottom) {
        setActiveId(elements[elements.length - 1].id);
        return;
      }

      let current = fallbackFirst ? elements[0].id : '';
      for (const el of elements) {
        if (el.getBoundingClientRect().top <= offset) {
          current = el.id;
        } else {
          break;
        }
      }

      setActiveId(current);
    };

    const scheduleCompute = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(computeActive);
    };

    computeActive();

    window.addEventListener('scroll', scheduleCompute, { passive: true });
    window.addEventListener('resize', scheduleCompute, { passive: true });
    window.addEventListener('hashchange', scheduleCompute);
    window.addEventListener('popstate', scheduleCompute);

    // Re-sync after dynamic layout shifts (e.g., timeline filter switches)
    const mutationObserver = new MutationObserver(scheduleCompute);
    const mainEl = document.getElementById('main-content');
    if (mainEl) {
      mutationObserver.observe(mainEl, { childList: true, subtree: true });
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', scheduleCompute);
      window.removeEventListener('resize', scheduleCompute);
      window.removeEventListener('hashchange', scheduleCompute);
      window.removeEventListener('popstate', scheduleCompute);
      mutationObserver.disconnect();
    };
  }, [enabled, fallbackFirst, idsKey, offset]);

  return activeId;
}
