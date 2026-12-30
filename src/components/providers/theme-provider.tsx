'use client';

import { ThemeProvider as NextThemesProvider } from 'next-themes';
import {
  sanitizeThemeBootstrap,
  THEME_BOOTSTRAP_ATTR,
  THEME_STORAGE_KEY,
} from '@/lib/theme';
import { ThemeColorSync } from './theme-color-sync';
import type { ReactNode } from 'react';

sanitizeThemeBootstrap(THEME_STORAGE_KEY);

interface ThemeProviderProps {
  children: ReactNode;
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  return (
    <NextThemesProvider
      attribute={[THEME_BOOTSTRAP_ATTR, 'class']}
      storageKey={THEME_STORAGE_KEY}
      defaultTheme="system"
      themes={['dark', 'light']}
      enableSystem
      enableColorScheme
      disableTransitionOnChange={false}
    >
      <ThemeColorSync />
      {children}
    </NextThemesProvider>
  );
}
