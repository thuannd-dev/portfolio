import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { ArrowUpRight, FileText, MapPin, Phone } from 'lucide-react';
import { NotchedDivider } from '@/components/ui/notched-divider';
import { ContactForm } from '@/components/sections/contact-form';
import { profile } from '@/data/profile';
import { CONTACT_FLASH_COOKIE, resolveVerifiedContactStatus } from '@/lib/contact-flash';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  path: '/contact',
  title: 'Contact',
  description: `Get in touch with ${profile.name} regarding AI & Full-Stack Software Engineer roles (.NET / Python) or technical collaborations.`,
});

// Run immediately after the form markup, before React can replace browser-restored values.
const PRE_HYDRATION_TRACKER_SCRIPT = `
  (() => {
    const form = document.querySelector('form[action="/api/contact"]');
    if (!form) return;

    const dirty = Object.create(null);
    window.__contactPreHydrationDirty = dirty;

    function markDirty({ target }) {
      if (['contact-name', 'contact-email', 'contact-message'].includes(target.id)) {
        dirty[target.name] = true;
      }
    }

    form.addEventListener('input', markDirty, true);
    form.addEventListener('change', markDirty, true);
    window.__contactPreHydrationCleanup = () => {
      form.removeEventListener('input', markDirty, true);
      form.removeEventListener('change', markDirty, true);
      delete window.__contactPreHydrationDirty;
      delete window.__contactPreHydrationCleanup;
    };
  })();
`;

interface ContactPageProps {
  searchParams: Promise<{
    status?: string | string[];
    code?: string | string[];
  }>;
}

export default async function ContactPage({ searchParams }: ContactPageProps) {
  const [params, cookieStore] = await Promise.all([searchParams, cookies()]);
  const rawStatus = typeof params.status === 'string' ? params.status : undefined;
  const flashCookie = cookieStore.get(CONTACT_FLASH_COOKIE)?.value;
  const initialStatus = resolveVerifiedContactStatus(rawStatus, flashCookie);
  const initialCode =
    initialStatus === 'error' && typeof params.code === 'string' ? params.code : undefined;

  return (
    <div className="mx-auto max-w-[var(--container-max)] px-6 compact:px-[7.5vw] py-20 md:px-12 md:py-28">
      <div className="grid grid-cols-1 gap-14 @min-[64rem]/page:grid-cols-12">
        {/* Left Context Column */}
        <div className="space-y-6 @min-[64rem]/page:col-span-5">
          <NotchedDivider index="04" label="Say Hello" />

          <h1 className="font-display text-4xl font-bold text-[var(--text-primary)] sm:text-5xl">
            Let’s build something reliable together.
          </h1>

          <p className="text-base leading-relaxed text-[var(--text-secondary)]">
            {profile.availability.active
              ? 'Feel free to send an interview invite, share a role, or ask about any architecture in my portfolio.'
              : 'Feel free to reach out about engineering collaborations or ask about any architecture in my portfolio.'}
          </p>

          <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-5 font-mono text-xs">
            <div
              className={
                profile.availability.active
                  ? 'flex items-center gap-2 text-[var(--accent-secondary)]'
                  : 'flex items-center gap-2 text-[var(--text-secondary)]'
              }
            >
              <span
                aria-hidden="true"
                className={
                  profile.availability.active
                    ? 'h-2 w-2 rounded-full bg-[var(--accent-secondary)]'
                    : 'h-2 w-2 rounded-full bg-[var(--text-muted)]'
                }
              />
              {profile.availability.active
                ? profile.availability.label
                : 'Currently focused on ongoing engineering work'}
            </div>
            <p className="text-[var(--text-secondary)]">{profile.availability.detail}</p>
            <div className="flex items-center gap-1.5 pt-1 text-[var(--text-muted)]">
              <MapPin className="h-3.5 w-3.5" />
              {profile.location} · {profile.timezone}
            </div>
            <div className="flex items-center gap-1.5 text-[var(--text-muted)]">
              <Phone className="h-3.5 w-3.5" />
              <a
                href={`tel:${profile.phone.replace(/\s+/g, '')}`}
                className="hover:text-[var(--accent-primary)]"
              >
                {profile.phone}
              </a>
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--text-muted)]">
              Profiles &amp; Resume
            </p>
            <div className="flex flex-wrap gap-3">
              {profile.socials.map((social) => (
                <a
                  key={social.label}
                  href={social.href}
                  target={social.href.startsWith('http') ? '_blank' : undefined}
                  rel={social.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 font-mono text-xs text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
                >
                  {social.label}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              ))}
              <a
                href={profile.resumeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-accent)] bg-[var(--accent-glow)]/50 px-4 py-2 font-mono text-xs text-[var(--accent-secondary)] transition-colors hover:bg-[var(--accent-primary)] hover:text-[var(--accent-primary-fg)]"
              >
                <FileText className="h-3.5 w-3.5" />
                Resume PDF
              </a>
            </div>
          </div>
        </div>

        {/* Right Form Column */}
        <div className="@min-[64rem]/page:col-span-7">
          <ContactForm initialStatus={initialStatus} initialCode={initialCode} />
          <script
            suppressHydrationWarning
            dangerouslySetInnerHTML={{ __html: PRE_HYDRATION_TRACKER_SCRIPT }}
          />
        </div>
      </div>
    </div>
  );
}
