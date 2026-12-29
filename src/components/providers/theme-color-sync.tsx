'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';

export function ThemeColorSync() {
  const { theme } = useTheme();
  const pathname = usePathname();

  useEffect(() => {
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
  }, [theme, pathname]);

  return null;
}
