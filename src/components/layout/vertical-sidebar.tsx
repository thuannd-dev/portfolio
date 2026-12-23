'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { FileText, Github, Linkedin, Mail, Menu, X } from 'lucide-react';
import { Monogram } from '@/components/ui/monogram';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { profile } from '@/data/profile';
import { cn } from '@/lib/utils';

interface NavItem {
  label: string;
  href: string;
  sectionId?: string;
  matchPrefix?: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Projects', href: '/#projects', sectionId: 'projects', matchPrefix: '/projects' },
  { label: 'Skills', href: '/#skills', sectionId: 'skills' },
  { label: 'Experience', href: '/#experience', sectionId: 'experience' },
  { label: 'Articles', href: '/articles', matchPrefix: '/articles' },
  { label: 'Uses', href: '/uses', matchPrefix: '/uses' },
  { label: 'Contact', href: '/contact', matchPrefix: '/contact' },
];

export function VerticalSidebar() {
  const pathname = usePathname();
  const [activeSection, setActiveSection] = useState<string>('');
  const [mobileOpen, setMobileOpen] = useState(false);

  // Scroll-spy for home page sections
  useEffect(() => {
    if (pathname !== '/') {
      setActiveSection('');
      return;
    }

    const sectionIds = ['intro', 'projects', 'skills', 'experience', 'about'];
    const elements = sectionIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id);
        }
      },
      { rootMargin: '-25% 0px -45% 0px', threshold: [0.1, 0.35, 0.6] }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [pathname]);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  function isNavActive(item: NavItem): boolean {
    if (pathname === '/') {
      return Boolean(item.sectionId && activeSection === item.sectionId);
    }
    if (item.matchPrefix) {
      return pathname === item.matchPrefix || pathname.startsWith(`${item.matchPrefix}/`);
    }
    return false;
  }

  return (
    <>
      {/* Desktop Fixed Vertical Rail (Sample #4 signature shell) */}
      <aside
        aria-label="Primary navigation"
        className="fixed inset-y-0 left-0 z-40 hidden w-[var(--sidebar-width)] flex-col items-center justify-between border-r border-[var(--border-subtle)] bg-[var(--bg-glass)] py-7 backdrop-blur-md lg:flex"
      >
        <Link
          href="/"
          aria-label={`${profile.name} — Home`}
          className="focus-visible:outline-none"
        >
          <Monogram label={profile.monogram} />
        </Link>

        <nav className="flex flex-col items-center gap-6" aria-label="Site sections">
          {NAV_ITEMS.map((item) => {
            const active = isNavActive(item);
            return (
              <Link
                key={item.label}
                href={item.href}
                className={cn(
                  'group relative flex items-center justify-center py-1 font-mono text-[11px] font-medium uppercase tracking-[0.18em] transition-colors duration-200 [writing-mode:vertical-rl] rotate-180',
                  active
                    ? 'text-[var(--accent-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute -right-[14px] top-1/2 h-5 w-[2px] -translate-y-1/2 transition-all duration-200',
                    active
                      ? 'bg-[var(--accent-primary)] opacity-100'
                      : 'bg-[var(--text-primary)] opacity-0 group-hover:opacity-40'
                  )}
                />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex flex-col items-center gap-4">
          {profile.socials.map((social) => {
            const Icon =
              social.icon === 'github'
                ? Github
                : social.icon === 'linkedin'
                  ? Linkedin
                  : Mail;
            return (
              <a
                key={social.label}
                href={social.href}
                target={social.href.startsWith('http') ? '_blank' : undefined}
                rel={social.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                aria-label={social.label}
                title={social.label}
                className="text-[var(--text-muted)] transition-colors duration-200 hover:text-[var(--accent-primary)]"
              >
                <Icon className="h-[18px] w-[18px]" />
              </a>
            );
          })}
          <a
            href={profile.resumeUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Download Resume PDF"
            title="View / Download Resume (PDF)"
            className="mt-1 flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] text-[var(--text-muted)] transition-all duration-200 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
          >
            <FileText className="h-4 w-4" />
          </a>
        </div>
      </aside>

      {/* Desktop Top-Right Floating Theme Toggle */}
      <div className="fixed right-6 top-6 z-40 hidden lg:block">
        <ThemeToggle />
      </div>

      {/* Mobile Top Header */}
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-glass)] px-5 py-3.5 backdrop-blur-md lg:hidden">
        <Link href="/" aria-label={`${profile.name} — Home`} className="flex items-center gap-3">
          <Monogram label={profile.monogram} className="h-9 w-9" />
          <span className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-primary)]">
            {profile.name}
          </span>
        </Link>

        <div className="flex items-center gap-2.5">
          <ThemeToggle className="h-9 w-9" />
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] cursor-pointer"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-x-0 top-[65px] bottom-0 z-30 flex flex-col justify-between bg-[var(--bg-primary)]/95 px-6 py-8 backdrop-blur-xl lg:hidden"
          >
            <nav className="flex flex-col gap-4">
              {NAV_ITEMS.map((item, idx) => {
                const active = isNavActive(item);
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      'flex items-baseline justify-between border-b border-[var(--border-subtle)] pb-4 font-display text-2xl font-semibold transition-colors',
                      active
                        ? 'text-[var(--accent-primary)]'
                        : 'text-[var(--text-primary)] hover:text-[var(--accent-primary)]'
                    )}
                  >
                    <span>{item.label}</span>
                    <span className="font-mono text-xs text-[var(--text-muted)]">
                      0{idx + 1}
                    </span>
                  </Link>
                );
              })}
            </nav>

            <div className="space-y-4">
              <a
                href={profile.resumeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-primary)] px-5 py-3 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary-fg)]"
              >
                <FileText className="h-4 w-4" />
                Download Resume (PDF)
              </a>
              <div className="flex items-center justify-center gap-6 pt-2">
                {profile.socials.map((social) => (
                  <a
                    key={social.label}
                    href={social.href}
                    target={social.href.startsWith('http') ? '_blank' : undefined}
                    rel={social.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                    className="font-mono text-xs text-[var(--text-secondary)] hover:text-[var(--accent-primary)]"
                  >
                    {social.label}
                  </a>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
