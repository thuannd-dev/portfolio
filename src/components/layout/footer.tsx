import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { profile } from '@/data/profile';

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/50">
      <div className="mx-auto flex max-w-[var(--container-max)] flex-col gap-6 px-6 py-10 sm:flex-row sm:items-center sm:justify-between md:px-12">
        <p className="font-mono text-xs text-[var(--text-secondary)]">
          © {year} <span className="font-semibold text-[var(--text-primary)]">{profile.name}</span>
          <span className="mx-2 opacity-40">·</span>
          {profile.location}
        </p>

        <div className="flex flex-wrap items-center gap-5 font-mono text-xs text-[var(--text-secondary)]">
          <Link href="/projects" className="transition-colors hover:text-[var(--accent-primary)]">
            Projects
          </Link>
          <Link href="/articles" className="transition-colors hover:text-[var(--accent-primary)]">
            Articles
          </Link>
          <Link href="/uses" className="transition-colors hover:text-[var(--accent-primary)]">
            Uses
          </Link>
          <Link href="/contact" className="transition-colors hover:text-[var(--accent-primary)]">
            Contact
          </Link>
          <a
            href={profile.resumeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[var(--accent-primary)] hover:underline"
          >
            Resume
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </footer>
  );
}
