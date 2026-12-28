import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { DecoderText } from '@/components/ui/decoder-text';

export const metadata: Metadata = {
  title: { absolute: 'Page Not Found' },
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[75vh] max-w-[var(--container-max)] flex-col items-start justify-center px-6 py-24 md:px-12">
      <p className="font-mono text-xs uppercase tracking-[0.22em] text-[var(--accent-primary)]">
        <DecoderText text="ERROR 404 · ROUTE NOT FOUND" />
      </p>
      <h1 className="mt-4 font-display text-5xl font-bold text-[var(--text-primary)] sm:text-6xl">
        Page doesn’t exist.
      </h1>
      <p className="mt-4 max-w-md text-base leading-relaxed text-[var(--text-secondary)]">
        The route you requested isn’t mapped in this portfolio. Head back home or browse selected
        engineering case studies.
      </p>
      <div className="mt-8 flex flex-wrap gap-4">
        <Link
          href="/"
          className="btn-tactile inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-6 py-3 font-mono text-xs font-bold uppercase tracking-wider text-[var(--accent-primary-fg)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back Home
        </Link>
        <Link
          href="/projects"
          className="inline-flex items-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-3 font-mono text-xs text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
        >
          View Projects
        </Link>
      </div>
    </div>
  );
}
