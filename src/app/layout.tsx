import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Inter, JetBrains_Mono, Space_Grotesk } from 'next/font/google';
import { ThemeProvider } from '@/components/providers/theme-provider';
import { VerticalSidebar } from '@/components/layout/vertical-sidebar';
import { Footer } from '@/components/layout/footer';
import { profile } from '@/data/profile';
import { DEFAULT_OG_IMAGE_URL, SITE_URL } from '@/lib/seo';
import './globals.css';

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-space-grotesk',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0d0f0c' },
    { media: '(prefers-color-scheme: light)', color: '#faf9f5' },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${profile.name} — Software Engineer (.NET, Python & AI)`,
    template: `%s · ${profile.name}`,
  },
  description: profile.tagline,
  keywords: [
    'AI Software Engineer',
    'Full-Stack Software Engineer',
    'Hybrid GraphRAG',
    'Agentic AI',
    'ReAct Agents',
    'MCP',
    'ASP.NET Core',
    'Python FastAPI',
    'Next.js',
    'Qdrant',
    'Neo4j',
    'PostgreSQL',
  ],
  authors: [{ name: profile.name }],
  openGraph: {
    type: 'website',
    locale: 'en_US',
    siteName: `${profile.name} — Portfolio`,
    title: `${profile.name} — Software Engineer (.NET, Python & AI)`,
    description: profile.tagline,
    images: [
      {
        url: DEFAULT_OG_IMAGE_URL,
        secureUrl: DEFAULT_OG_IMAGE_URL,
        width: 1200,
        height: 630,
        type: 'image/jpeg',
        alt: `${profile.name} — Software Engineer (.NET, Python & AI) Portfolio`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${profile.name} — Software Engineer (.NET, Python & AI)`,
    description: profile.tagline,
    images: [DEFAULT_OG_IMAGE_URL],
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${spaceGrotesk.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)] antialiased">
        <ThemeProvider>
          <a
            id="skip-to-main"
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-[var(--accent-primary)] focus:px-4 focus:py-2 focus:font-mono focus:text-xs focus:font-semibold focus:text-[var(--accent-primary-fg)]"
          >
            Skip to main content
          </a>

          <div id="app-shell-root">
            <VerticalSidebar />

            <div
              id="app-shell-main"
              className="flex min-h-screen flex-col lg:pl-[var(--sidebar-width)]"
            >
              <main id="main-content" className="flex-1">
                {children}
              </main>
              <Footer />
            </div>
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
