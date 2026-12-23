'use client';

import { useRef, useState, type ComponentPropsWithoutRef } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '@/lib/utils';

export function CodeBlock({
  children,
  className,
  ...props
}: ComponentPropsWithoutRef<'pre'>) {
  const preRef = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    const text = preRef.current?.innerText ?? '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard denied
    }
  }

  return (
    <div className="group relative my-6">
      <button
        type="button"
        onClick={handleCopy}
        aria-label="Copy code snippet"
        className="absolute right-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-secondary)] opacity-0 transition-all duration-200 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] focus:opacity-100 group-hover:opacity-100 cursor-pointer"
      >
        {copied ? (
          <>
            <Check className="h-3 w-3 text-[var(--accent-secondary)]" />
            Copied
          </>
        ) : (
          <>
            <Copy className="h-3 w-3" />
            Copy
          </>
        )}
      </button>
      <pre ref={preRef} className={cn(className)} {...props}>
        {children}
      </pre>
    </div>
  );
}
