'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import { ChevronDown, Monitor, Moon, Sun } from 'lucide-react';

const options = [
  { value: 'system', label: 'System', Icon: Monitor },
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
] as const;

export function ThemePreferences() {
  const id = useId();
  const { theme, systemTheme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = theme === 'light' || theme === 'dark' ? theme : 'system';

  useEffect(() => {
    if (!open) return;
    const container = root.current!;
    container.querySelector<HTMLInputElement>('input:checked')?.focus({ preventScroll: true });
    const close = () => setOpen(false);
    const outside = (event: Event) => {
      if (!container.contains(event.target as Node)) close();
    };
    const breakpoint = window.matchMedia('(min-width: 64rem)');
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    breakpoint.addEventListener('change', close);
    window.addEventListener('pagehide', close);
    window.addEventListener('popstate', close);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      breakpoint.removeEventListener('change', close);
      window.removeEventListener('pagehide', close);
      window.removeEventListener('popstate', close);
    };
  }, [open]);

  return (
    <div
      ref={root}
      onKeyDown={event => {
        if (!open || event.key !== 'Escape') return;
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus({ preventScroll: true });
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label="Theme preferences"
        title="Theme preferences"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(value => !value)}
        className="flex h-[40px] w-[30px] cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-primary)] aria-expanded:text-[var(--accent-primary)] lg:border lg:border-[var(--border-strong)] lg:bg-[var(--bg-glass)] lg:backdrop-blur-md lg:hover:border-[var(--accent-primary)]"
      >
        <ChevronDown aria-hidden="true" size={16} className={open ? 'rotate-180' : undefined} />
      </button>
      <div
        id={id}
        hidden={!open}
        className="absolute -right-[40px] top-[calc(100%+10px)] max-h-[calc(100dvh-110px)] w-[min(13rem,calc(100vw-64px))] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-2 text-[var(--text-primary)] shadow-[var(--shadow-card)] lg:right-0 lg:max-h-[calc(100dvh-8rem-24px)]"
      >
        {open && (
          <fieldset className="min-w-0">
            <legend className="sr-only">Theme</legend>
            {options.map(({ value, label, Icon }) => (
              <label
                key={value}
                className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-2 py-2 text-sm font-medium hover:bg-[var(--bg-surface-hover)] has-checked:bg-[var(--bg-surface)] has-focus-visible:outline-2 has-focus-visible:outline-[var(--accent-primary)] forced-colors:has-focus-visible:outline-none"
              >
                <Icon aria-hidden="true" size={16} className="shrink-0" />
                <span className="min-w-0 flex-1">
                  {label}
                  {value === 'system' && systemTheme && (
                    <span id={id + '-os'} aria-hidden="true" className="block text-xs text-[var(--text-muted)]">
                      {systemTheme === 'dark' ? 'Dark' : 'Light'}
                    </span>
                  )}
                </span>
                <input
                  type="radio"
                  name={id}
                  value={value}
                  checked={value === selected}
                  aria-describedby={value === 'system' && systemTheme ? id + '-os' : undefined}
                  onChange={() => setTheme(value)}
                  className="size-[16px] shrink-0 accent-[var(--accent-primary)] focus-visible:outline-transparent"
                />
              </label>
            ))}
          </fieldset>
        )}
      </div>
    </div>
  );
}
