'use client';

import { ThemeProvider as NextThemesProvider } from 'next-themes';
import { ThemeColorSync } from './theme-color-sync';
import type { ReactNode } from 'react';

interface ThemeProviderProps {
  children: ReactNode;
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  return (
    <NextThemesProvider
      attribute="class"
      storageKey="theme"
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
