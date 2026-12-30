'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import {
  inspectStoredTheme,
  isValidThemeChoice,
  removeInvalidThemeClass,
  sanitizeBootstrappedThemeAttr,
  sanitizeStoredTheme,
  THEME_STORAGE_KEY,
  type StoredThemeChoice,
} from '@/lib/theme';

function isLocalStorageArea(area: Storage | null): boolean {
  try {
    return area !== null && area === window.localStorage;
  } catch {
    return false;
  }
}

/**
 * Sync next-themes React state passively without writing back to localStorage.
 * next-themes@0.4.x handles storage events with:
 *   r.key === storageKey && (r.newValue ? setThemeState(r.newValue) : setTheme(defaultTheme))
 * Dispatching a valid StoredThemeChoice ('light' | 'dark' | 'system') takes the
 * state-only branch (0 localStorage.setItem calls) so an observer tab never
 * clobbers a newer cross-tab write during removeItem -> setItem or clear().
 */
function syncThemeStatePassively(target: StoredThemeChoice, storageArea: Storage | null) {
  window.dispatchEvent(
    new StorageEvent('storage', {
      key: THEME_STORAGE_KEY,
      newValue: target,
      storageArea,
    })
  );
}

export function ThemeColorSync() {
  const { theme, setTheme } = useTheme();
  const pathname = usePathname();

  // Capture cross-tab & cross-document storage events for the theme key before
  // next-themes' bubble-phase listener runs. Stay strictly passive (0 writes to
  // localStorage inside storage observers) to avoid cross-tab write-back races.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null) {
        if (!isLocalStorageArea(event.storageArea)) return;
        const live = inspectStoredTheme(THEME_STORAGE_KEY);
        syncThemeStatePassively(
          live.kind === 'valid' ? live.value : 'system',
          event.storageArea
        );
        return;
      }

      if (event.key !== THEME_STORAGE_KEY) return;

      // Same-origin iframes dispatch StorageEvents for sessionStorage too;
      // next-themes only checks event.key, so block non-localStorage events.
      if (!isLocalStorageArea(event.storageArea)) {
        event.stopImmediatePropagation();
        return;
      }

      if (event.newValue === null) {
        event.stopImmediatePropagation();
        const live = inspectStoredTheme(THEME_STORAGE_KEY);
        syncThemeStatePassively(
          live.kind === 'valid' ? live.value : 'system',
          event.storageArea
        );
        return;
      }

      if (isValidThemeChoice(event.newValue)) return;

      event.stopImmediatePropagation();
      removeInvalidThemeClass(event.newValue);
    };

    window.addEventListener('storage', onStorage, true);
    return () => window.removeEventListener('storage', onStorage, true);
  }, []);

  useEffect(() => {
    sanitizeBootstrappedThemeAttr();
    if (theme !== undefined && !isValidThemeChoice(theme)) {
      removeInvalidThemeClass(theme);
      const live = inspectStoredTheme(THEME_STORAGE_KEY);
      if (live.kind === 'invalid') sanitizeStoredTheme(THEME_STORAGE_KEY);
      setTheme(live.kind === 'valid' ? live.value : 'system');
      return;
    }
    // Keep Next's two media-qualified tags for no-JS and System. For a
    // manual choice both tags must agree, even if the OS changes later.
    const sync = () => {
      for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
        const dark = theme === 'dark' || (theme !== 'light' && meta.media.includes('dark'));
        const color = dark ? '#0d0f0c' : '#faf9f5';
        if (meta.content !== color) meta.content = color;
      }
    };
    sync();
    window.addEventListener('pageshow', sync);
    return () => window.removeEventListener('pageshow', sync);
  }, [theme, pathname, setTheme]);

  return null;
}
