export type StoredThemeChoice = 'system' | 'light' | 'dark';
export type EffectivePalette = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'theme';
export const THEME_BOOTSTRAP_ATTR = 'data-theme';

export type StoredThemeInspection =
  | { kind: 'valid'; value: StoredThemeChoice }
  | { kind: 'invalid'; raw: string }
  | { kind: 'missing' }
  | { kind: 'blocked' };

export function isValidThemeChoice(value: string | null | undefined): value is StoredThemeChoice {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function isEffectivePalette(value: string | null | undefined): value is EffectivePalette {
  return value === 'light' || value === 'dark';
}

export function resolveEffectivePalette(
  resolvedTheme: string | undefined,
  systemTheme: string | undefined
): EffectivePalette {
  if (resolvedTheme === 'dark' || resolvedTheme === 'light') return resolvedTheme;
  return systemTheme === 'dark' ? 'dark' : 'light';
}

/**
 * Remove a single-token invalid class that next-themes' SSR inline script may
 * have added to <html> (e.g. 'hidden', 'invisible', 'opacity-0', 'sepia').
 * Never touches effective palette classes ('light', 'dark'), whitespace strings,
 * or unrelated classes (fonts, accessibility, extensions).
 */
export function removeInvalidThemeClass(token: string | null | undefined): boolean {
  if (typeof document === 'undefined' || !token) return false;
  if (isEffectivePalette(token) || /\s/.test(token)) return false;
  const list = document.documentElement.classList;
  if (!list.contains(token)) return false;
  list.remove(token);
  return true;
}

export function inspectStoredTheme(storageKey = THEME_STORAGE_KEY): StoredThemeInspection {
  if (typeof window === 'undefined') return { kind: 'missing' };
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw === null) return { kind: 'missing' };
    if (isValidThemeChoice(raw)) return { kind: 'valid', value: raw };
    return { kind: 'invalid', raw };
  } catch {
    return { kind: 'blocked' };
  }
}

/**
 * Clean any invalid theme token stamped onto <html> by next-themes' bootstrap
 * inline script via data-theme, even if another tab already cleaned or updated
 * localStorage before this tab hydrated.
 */
export function sanitizeBootstrappedThemeAttr(attr = THEME_BOOTSTRAP_ATTR): boolean {
  if (typeof document === 'undefined') return false;
  const root = document.documentElement;
  if (typeof root.getAttribute !== 'function') return false;
  const stamped = root.getAttribute(attr);
  if (stamped === null || isEffectivePalette(stamped)) return false;
  removeInvalidThemeClass(stamped);
  if (typeof root.removeAttribute === 'function') root.removeAttribute(attr);
  return true;
}

/**
 * Remove invalid values (e.g. 'foo bar', 'hidden', 'invisible', 'opacity-0',
 * 'sepia', '') from localStorage and remove any single-token invalid class
 * already added onto <html>. Fails silently when storage is blocked.
 */
export function sanitizeStoredTheme(storageKey = THEME_STORAGE_KEY): boolean {
  const state = inspectStoredTheme(storageKey);
  if (state.kind !== 'invalid') return false;
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    // Storage access blocked (SecurityError) — still clean any leaked class below.
  }
  removeInvalidThemeClass(state.raw);
  return true;
}

/**
 * Run both bootstrap DOM attribute cleanup and localStorage cleanup before
 * ThemeProvider initializes.
 */
export function sanitizeThemeBootstrap(storageKey = THEME_STORAGE_KEY): boolean {
  const cleanedAttr = sanitizeBootstrappedThemeAttr();
  const cleanedStorage = sanitizeStoredTheme(storageKey);
  return cleanedAttr || cleanedStorage;
}
