'use client';

import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { FileText, Github, Linkedin, Mail, Menu, X } from 'lucide-react';
import { Monogram } from '@/components/ui/monogram';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { profile } from '@/data/profile';
import { useActiveHeading } from '@/hooks/use-active-heading';
import { useDialogFocusTrap } from '@/hooks/use-dialog-focus-trap';
import { useMotionPreference } from '@/hooks/use-motion-preference';
import { cn } from '@/lib/utils';
import styles from './vertical-sidebar.module.css';

interface NavItem {
  label: string;
  href: string;
  sectionId?: string;
  matchPrefix?: string;
}

const HOME_SECTION_IDS = ['intro', 'projects', 'experience', 'skills', 'about'];
const MOBILE_DRAWER_BACKGROUND_IDS = [
  'app-shell-main',
  'mobile-site-header',
  'skip-to-main',
] as const;

const NAV_ITEMS: NavItem[] = [
  { label: 'Projects', href: '/#projects', sectionId: 'projects', matchPrefix: '/projects' },
  { label: 'Experience', href: '/#experience', sectionId: 'experience' },
  { label: 'Skills', href: '/#skills', sectionId: 'skills' },
  { label: 'About', href: '/#about', sectionId: 'about' },
  { label: 'Articles', href: '/articles', matchPrefix: '/articles' },
  { label: 'Uses', href: '/uses', matchPrefix: '/uses' },
  { label: 'Contact', href: '/contact', matchPrefix: '/contact' },
];

export function VerticalSidebar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarReady, setSidebarReady] = useState(false);
  const prefersReducedMotion = useMotionPreference();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const skipReturnFocusRef = useRef(false);
  const pendingSectionIdRef = useRef<string | null>(null);
  const keyboardRequest = useRef<AbortController | null>(null);

  const activeSection = useActiveHeading(HOME_SECTION_IDS, {
    offset: 140,
    enabled: pathname === '/',
  });

  const focusSectionHeading = useCallback((sectionId: string, request?: AbortController) => {
    const headingId = `${sectionId}-heading`;
    let attempts = 0;

    const tryFocus = () => {
      if (request?.signal.aborted) return;
      const target =
        document.getElementById(headingId) ?? document.getElementById(sectionId);
      if (target && (!request || window.location.hash === '#' + sectionId)) {
        request?.abort();
        target.focus({ preventScroll: true });
        if (request && document.activeElement === target) {
          target.classList.add(styles.sectionTarget);
          target.addEventListener('blur', () => target.classList.remove(styles.sectionTarget), {
            once: true,
          });
        }
        return;
      }
      attempts += 1;
      if (attempts < 20) {
        requestAnimationFrame(tryFocus);
      } else {
        request?.abort();
      }
    };

    requestAnimationFrame(() => {
      requestAnimationFrame(tryFocus);
    });
  }, []);

  // Let Next own the hash and scroll. A later interaction must win over
  // delayed focus, especially while the home route is still loading.
  function handleDesktopLink(event: MouseEvent<HTMLAnchorElement>, sectionId?: string) {
    if (!sectionId || event.defaultPrevented || event.button !== 0 || event.detail !== 0 ||
        event.metaKey || event.ctrlKey || event.altKey || event.shiftKey ||
        event.currentTarget.target === '_blank') return;

    keyboardRequest.current?.abort();
    const request = new AbortController();
    keyboardRequest.current = request;
    const cancel = () => request.abort();
    const options = { signal: request.signal, capture: true };
    for (const type of ['pointerdown', 'keydown', 'focusin', 'popstate']) {
      window.addEventListener(type, cancel, options);
    }
    const expiry = window.setTimeout(cancel, 5000);
    request.signal.addEventListener('abort', () => {
      window.clearTimeout(expiry);
      keyboardRequest.current = null;
      pendingSectionIdRef.current = null;
    }, { once: true });
    if (pathname === '/') focusSectionHeading(sectionId, request);
    else pendingSectionIdRef.current = sectionId;
  }

  useEffect(() => {
    setSidebarReady(true);
    return () => keyboardRequest.current?.abort();
  }, []);

  const closeDrawer = useCallback(() => {
    setMobileOpen(false);
  }, []);

  const handleMobileNavClick = useCallback(
    (item: NavItem) => {
      if (item.sectionId) {
        skipReturnFocusRef.current = true;
        setMobileOpen(false);
        if (pathname === '/') {
          focusSectionHeading(item.sectionId);
        } else {
          pendingSectionIdRef.current = item.sectionId;
        }
        return;
      }
      setMobileOpen(false);
    },
    [focusSectionHeading, pathname]
  );

  // The sidebar stays mounted when navigating back to a home section.
  useEffect(() => {
    setMobileOpen(false);
    if (pathname === '/' && pendingSectionIdRef.current) {
      const sectionId = pendingSectionIdRef.current;
      pendingSectionIdRef.current = null;
      focusSectionHeading(sectionId, keyboardRequest.current ?? undefined);
    } else if (pathname !== '/') {
      keyboardRequest.current?.abort();
    }
  }, [focusSectionHeading, pathname]);

  // Close mobile drawer automatically when resizing to desktop breakpoint
  useEffect(() => {
    if (!mobileOpen) return;

    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        setMobileOpen(false);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [mobileOpen]);

  // Focus trap, Escape close, background inert, and focus restoration
  useDialogFocusTrap({
    isOpen: mobileOpen,
    containerRef: drawerRef,
    onClose: closeDrawer,
    initialFocusRef: drawerCloseRef,
    returnFocusRef: menuButtonRef,
    skipReturnFocusRef,
    backgroundElementIds: MOBILE_DRAWER_BACKGROUND_IDS,
  });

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
      {/* Desktop Fixed Vertical Rail */}
      <aside
        aria-label="Primary navigation"
        data-sidebar-ready={sidebarReady ? 'true' : undefined}
        className="fixed inset-y-0 left-0 z-40 hidden h-dvh w-[var(--sidebar-width)] flex-col items-center justify-between gap-[min(0.375rem,6px)] overflow-hidden border-r border-[var(--border-subtle)] bg-[var(--bg-glass)] py-[min(0.5rem,8px)] backdrop-blur-md [@media(min-height:840px)]:gap-5 [@media(min-height:840px)]:py-6 lg:flex"
      >
        <Link
          href="/"
          aria-label={`${profile.monogram} — ${profile.name} Home`}
          className="shrink-0 rounded-md"
        >
          <Monogram
            label={profile.monogram}
            className="h-8 w-8 [@media(min-height:840px)]:h-[min(2.75rem,76px)] [@media(min-height:840px)]:w-[min(2.75rem,76px)]"
          />
        </Link>

        <div className="flex min-h-0 w-full flex-1 justify-center [container:rail/size]">
          <nav
            aria-label="Site sections"
            className="flex w-full flex-col items-center overflow-y-auto py-[2px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <div className={styles.links}>
              {NAV_ITEMS.map((item) => {
                const active = isNavActive(item);
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    onClick={event => handleDesktopLink(event, item.sectionId)}
                    aria-current={active ? (pathname === '/' ? 'location' : 'page') : undefined}
                    className={cn(
                      'group relative flex items-center justify-center rounded-sm font-mono font-medium uppercase transition-colors duration-200 [writing-mode:vertical-rl] rotate-180',
                      active
                        ? 'text-[var(--accent-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-[10px] top-1/2 h-3 w-[2px] -translate-y-1/2 bg-[var(--accent-primary)] opacity-0 transition-opacity duration-200 [@media(min-height:840px)]:h-5"
                    />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </nav>
        </div>

        <div
          className={cn(
            styles.actions,
            'flex shrink-0 flex-col items-center gap-1.5 [@media(min-height:840px)]:gap-3.5'
          )}
        >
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
                className="rounded-sm p-0.5 text-[var(--text-muted)] transition-colors duration-200 hover:text-[var(--accent-primary)]"
              >
                <Icon className="h-4 w-4 [@media(min-height:840px)]:h-[18px] [@media(min-height:840px)]:w-[18px]" />
              </a>
            );
          })}
          <a
            href={profile.resumeUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Download Resume PDF"
            title="View / Download Resume (PDF)"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] text-[var(--text-muted)] transition-colors duration-200 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] [@media(min-height:840px)]:mt-1 [@media(min-height:840px)]:h-8 [@media(min-height:840px)]:w-8"
          >
            <FileText className="h-3.5 w-3.5 [@media(min-height:840px)]:h-4 [@media(min-height:840px)]:w-4" />
          </a>
        </div>
      </aside>

      {/* Desktop Top-Right Floating Theme Toggle */}
      <div className="fixed right-6 top-6 z-40 hidden lg:block">
        <ThemeToggle />
      </div>

      {/* Mobile Top Header — keeps menu controls inside 320px even under 150–200% font scaling */}
      <header
        id="mobile-site-header"
        className={cn(
          styles.mobileHeader,
          'sticky top-0 z-40 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-glass)] px-3.5 py-2.5 backdrop-blur-md sm:px-5 sm:py-3 lg:hidden'
        )}
      >
        <Link href="/" className="flex min-w-0 items-center gap-2.5 rounded-md sm:gap-3">
          <Monogram label={profile.monogram} className="h-[36px] w-[36px] shrink-0" />
          <span className="hidden min-w-0 truncate font-mono text-xs font-semibold tracking-[0.08em] text-[var(--text-primary)] min-[340px]:inline">
            thuannd.cv
          </span>
          <span className="sr-only"> — {profile.name} Home</span>
        </Link>

        <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          <ThemeToggle className="h-[40px] w-[40px] shrink-0" />
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            aria-hidden={mobileOpen || undefined}
            tabIndex={mobileOpen ? -1 : undefined}
            className={cn(
              'inline-flex h-[40px] w-[40px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]',
              mobileOpen && 'pointer-events-none invisible'
            )}
          >
            <Menu className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Mobile Navigation Drawer (full-viewport modal) */}
      <AnimatePresence>
        {mobileOpen ? (
          <motion.div
            ref={drawerRef}
            id="mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
            tabIndex={-1}
            initial={prefersReducedMotion ? false : { opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: -12 }}
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
            }
            className="@container/drawer fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-[var(--bg-primary)] lg:hidden"
          >
            <div className="flex min-h-full flex-col justify-between gap-5 px-6 py-5 @max-[16rem]/drawer:px-[5vw] [@media(max-height:520px)]:gap-3 [@media(max-height:520px)]:py-3">
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-y-2 [@media(max-height:520px)]:mb-2">
                  <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--text-muted)]">
                    Navigation
                  </span>
                  <button
                    ref={drawerCloseRef}
                    type="button"
                    onClick={closeDrawer}
                    aria-label="Close navigation menu"
                    className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 font-mono text-xs text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] cursor-pointer [@media(max-height:520px)]:h-8"
                  >
                    <X className="h-3.5 w-3.5" />
                    Close
                  </button>
                </div>

                <nav
                  aria-label="Mobile site sections"
                  className="flex flex-col gap-3 [@media(max-height:520px)]:grid [@media(max-height:520px)]:grid-cols-2 [@media(max-height:520px)]:gap-x-8 [@media(max-height:520px)]:gap-y-1.5"
                >
                  {NAV_ITEMS.map((item, idx) => {
                    const active = isNavActive(item);
                    return (
                      <Link
                        key={item.label}
                        href={item.href}
                        aria-current={
                          active ? (pathname === '/' ? 'location' : 'page') : undefined
                        }
                        onClick={() => handleMobileNavClick(item)}
                        className={cn(
                          'flex items-baseline justify-between gap-3 border-b border-[var(--border-subtle)] pb-3 font-display text-xl font-semibold transition-colors @max-[16rem]/drawer:text-lg [@media(max-height:520px)]:pb-1.5 [@media(max-height:520px)]:text-base',
                          active
                            ? 'text-[var(--accent-primary)]'
                            : 'text-[var(--text-primary)] hover:text-[var(--accent-primary)]'
                        )}
                      >
                        <span className="min-w-0 break-words">{item.label}</span>
                        <span className="shrink-0 font-mono text-xs text-[var(--text-muted)] @max-[16rem]/drawer:hidden">
                          0{idx + 1}
                        </span>
                      </Link>
                    );
                  })}
                </nav>
              </div>

              <div className="space-y-4 [@media(max-height:520px)]:flex [@media(max-height:520px)]:flex-wrap [@media(max-height:520px)]:items-center [@media(max-height:520px)]:justify-between [@media(max-height:520px)]:gap-3 [@media(max-height:520px)]:space-y-0">
                <a
                  href={profile.resumeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-primary)] px-5 py-3 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary-fg)] [@media(max-height:520px)]:w-auto [@media(max-height:520px)]:py-2"
                >
                  <FileText className="h-4 w-4" />
                  Download Resume (PDF)
                </a>
                <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-1 [@media(max-height:520px)]:pt-0">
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
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
