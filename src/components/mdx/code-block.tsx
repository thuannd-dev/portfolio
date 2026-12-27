'use client';

import { useEffect, useRef, useState, type ComponentPropsWithoutRef } from 'react';
import { AlertCircle, Check, Copy } from 'lucide-react';
import { cn } from '@/lib/utils';

type CopyStatus = 'idle' | 'copied' | 'error';

export function CodeBlock({
  children,
  className,
  ...props
}: ComponentPropsWithoutRef<'pre'>) {
  const preRef = useRef<HTMLPreElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  async function handleCopy() {
    const text = preRef.current?.innerText ?? '';
    if (!text) return;

    if (timerRef.current) clearTimeout(timerRef.current);

    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('error');
    }

    timerRef.current = setTimeout(() => setCopyStatus('idle'), 2000);
  }

  return (
    <div className="group relative my-6">
      <button
        type="button"
        onClick={handleCopy}
        aria-label="Copy code snippet"
        className={cn(
          'absolute right-3 top-3 z-10 inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-secondary)] transition-all duration-200 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] focus-visible:opacity-100',
          copyStatus === 'idle'
            ? 'opacity-100 md:[@media(hover:hover)_and_(pointer:fine)]:opacity-0 md:[@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100'
            : 'opacity-100'
        )}
      >
        {copyStatus === 'copied' ? (
          <>
            <Check className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
            Copied
          </>
        ) : copyStatus === 'error' ? (
          <>
            <AlertCircle className="h-3.5 w-3.5 text-red-500" />
            Copy failed
          </>
        ) : (
          <>
            <Copy className="h-3.5 w-3.5" />
            Copy
          </>
        )}
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {copyStatus === 'copied'
          ? 'Code copied to clipboard'
          : copyStatus === 'error'
            ? 'Could not copy code to clipboard'
            : ''}
      </span>
      <pre ref={preRef} className={cn('!pt-12 md:!pt-[1.15rem]', className)} {...props}>
        {children}
      </pre>
    </div>
  );
}
