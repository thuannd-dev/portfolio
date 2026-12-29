import Link from 'next/link';
import { ArrowUpRight, Github, Linkedin, Mail } from 'lucide-react';
import { profile } from '@/data/profile';

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/50">
      <div className="mx-auto flex max-w-[var(--container-max)] flex-col gap-6 px-6 py-10 md:px-12 @min-[64rem]/page:flex-row @min-[64rem]/page:items-center @min-[64rem]/page:justify-between">
        <div className="flex min-w-0 flex-col gap-3 @min-[40rem]/page:flex-row @min-[40rem]/page:items-center @min-[40rem]/page:gap-5">
          <p className="font-mono text-xs text-[var(--text-secondary)]">
            © {year} <span className="font-semibold text-[var(--text-primary)]">{profile.name}</span>
            <span className="mx-2 opacity-40">·</span>
            {profile.location}
          </p>

          <div role="group" className="flex max-w-full shrink-0 flex-wrap @min-[40rem]/page:w-max items-center gap-x-3.5 gap-y-2" aria-label="Social profiles">
            {profile.socials.map((social) => {
              const Icon =
                social.icon === 'github'
                  ? Github
                  : social.icon === 'linkedin'
                    ? Linkedin
                    : Mail;
              const isExternal = social.href.startsWith('http');
              return (
                <a
                  key={social.label}
                  href={social.href}
                  target={isExternal ? '_blank' : undefined}
                  rel={isExternal ? 'noopener noreferrer' : undefined}
                  aria-label={social.label}
                  title={`${social.label} (${social.handle})`}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono text-xs text-[var(--text-muted)] transition-colors hover:text-[var(--accent-primary)]"
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{social.label}</span>
                </a>
              );
            })}
          </div>
        </div>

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
