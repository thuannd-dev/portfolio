'use client';

import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { usePathname } from 'next/navigation';
import { Moon, Sun } from 'lucide-react';
import { resolveEffectivePalette } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { ThemePreferences } from './theme-preferences';

interface ThemeToggleProps {
  className?: string;
}

export function ThemeToggle({ className }: ThemeToggleProps) {
  const { resolvedTheme, systemTheme, setTheme } = useTheme();
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const effective = resolveEffectivePalette(resolvedTheme, systemTheme);
  const next = effective === 'dark' ? 'light' : 'dark';
  const label = mounted ? `Switch to ${next} mode` : 'Toggle theme';

  return (
    <div className="relative flex shrink-0 items-center gap-1">
      <ThemePreferences key={pathname} />
      <button
        type="button"
        onClick={() => setTheme(next)}
        aria-label={label}
        title={label}
        className={cn(
          'group inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-glass)] text-[var(--text-primary)] backdrop-blur-md transition-colors duration-200 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]',
          className
        )}
      >
        <Sun aria-hidden="true" className="[display:var(--switch-to-light)] h-4 w-4 transition-transform duration-300 group-hover:rotate-45" />
        <Moon aria-hidden="true" className="[display:var(--switch-to-dark)] h-4 w-4 transition-transform duration-300 group-hover:-rotate-12" />
      </button>
    </div>
  );
}
