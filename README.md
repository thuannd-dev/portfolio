# Nguyễn Dương Thuận — Software Engineer Portfolio (`thuannd.cv`)

Personal Software Engineer portfolio & engineering blog built with **Next.js 15 (App Router)**, **TypeScript**, **Tailwind CSS v4**, **Framer Motion**, **Three.js (custom GLSL)**, and **MDX + Shiki**.

Live site: [https://thuannd.cv](https://thuannd.cv)

---

## Architecture & Engineering Highlights

- **Obsidian + Electric Lime / Mint Design System** — Dark Mode default with Light Mode toggle (`next-themes`) and WCAG AA (`>= 4.5:1`) contrast across primary, secondary, and muted text tokens.
- **No-JS Progressive Enhancement** — Core homepage content, project listings, and `/contact` (`POST /api/contact` with `303` redirect and zero PII in URLs) remain fully readable and functional even when JavaScript is disabled.
- **Interactive Semantic SVG Architecture Diagrams** — Zoom/Pan, Fullscreen Lightbox with `inert` focus trap, `Fit` (`100%`) default, `Focus` (`160%`) node centering, synchronized `Diagram | Steps` mobile-friendly list view, keyboard `tablist` navigation, and `<noscript>` component summaries.
- **Type-Safe MDX Case Studies & Articles** — Strict **Zod** build-time frontmatter validation, HAST-extracted Table of Contents (100% anchor parity with `rehype-slug`), Shiki dual-theme syntax highlighting, and bidirectional Case Study ↔ Article cross-links.
- **Hardened Contact API (`/api/contact`)** — JSON, URL-encoded and multipart form support, 16 KiB payload cap (`413`), per-IP sliding-window rate limiting (`429`), honeypot spam filtering, 10s upstream timeouts (`504`), strict provider verification (`502`), and production `503 MAIL_NOT_CONFIGURED` fail-safe (zero PII logged in dev preview).
- **SEO & Structured Data** — Per-route self-referencing canonicals, OpenGraph & Twitter cards (`/images/og-cover-v2.jpg`), `sitemap.xml`, `robots.txt`, and Schema.org JSON-LD (`Person`, `WebSite`, `TechArticle`, `BlogPosting`, `BreadcrumbList`).

---

## Local Development & Verification

```bash
# 1. Install dependencies
npm ci

# 2. Run local dev server (http://localhost:3000) or production preview (http://localhost:3005)
npm run dev
# npm run build && npm run start -- -p 3005

# 3. Full verification pipeline (matches GitHub Actions CI; Playwright uses 127.0.0.1:3105 on the same .next build)
npm run typecheck
npm run lint
npm run test:content
npm run build
npm run test:e2e
# First-time setup on a fresh machine to install Chromium:
npx playwright install chromium
npm run test:browser:desktop
# Economy policy verification (requires a build with NEXT_PUBLIC_PROJECT_PREVIEW_MODE=economy):
# NEXT_PUBLIC_PROJECT_PREVIEW_MODE=economy npm run build && npm run test:browser
npm run test:visual-mutations

# Or run all fast Node tests after build
npm test
```

### Automated Test Suites (`tests/`)

| Suite | Coverage |
|---|---|
| `tests/preview-policy.test.mjs` | Unit tests for `NEXT_PUBLIC_PROJECT_PREVIEW_MODE` (`auto` default vs `economy` fallback), desktop media/hardware resolution (`1024px`, `4 GiB`, `4` cores), dynamic `2/3`-slot pool limits, batch revocation, and reentrant coordination |
| `tests/desktop-3d/*.spec.ts` | Dedicated desktop 3D retention suite (`npm run test:browser:desktop` via `playwright.desktop.config.ts`) covering 3-scene retention across scroll/Contact/Home cycles, offscreen 0-draw idle & mid-opening resume, `1024↔1023px` / mobile / low-hardware mode transitions, BFCache & global release, context-loss recovery, and Light/Dark DPR 1–2 appearance |
| `tests/visual-mutations/device-screens.spec.ts` | Projected 3D screen regression guards (`npm run test:visual-mutations`) verifying each device screen detector fails when key UI elements are masked |
| `tests/content.test.mjs` | Strict Zod MDX frontmatter integrity (`.strict()` unknown-key rejection, real calendar dates, `PROJECT_DISCIPLINES` sync), public image/PDF existence, diagram graph consistency, and internal cross-links |
| `tests/diagram-geometry.test.mjs` | Pure unit tests for 2D `Fit` scaling (`844×390` landscape, `390×844` portrait, `1366×768` desktop) and unified `Locate` pan/bounding-box projection for both inline (`min-w-[620px]`) and fullscreen stages |
| `tests/contact-provider.test.mjs` | Unit tests for Resend & Web3Forms receipt/timeout classification (`504` on pre-header & body-read aborts, `502` on malformed/unconfirmed JSON, `200` + `Idempotency-Key`), `contact_flash` HTTPS/cookie helpers, validation banner derivation, and UTC calendar formatting |
| `tests/build-output.test.mjs` | 100% TOC link ↔ rendered heading ID match, self-referencing canonicals & OG/Twitter tags (`Page Not Found` + `noindex` on `404`), 4-source `updatedAt` sync (`MDX` ↔ `article:modified_time` ↔ `JSON-LD` ↔ `sitemap.xml`), Schema.org JSON-LD, SSR no-JS visibility, and meta description length |
| `tests/contact-api.test.mjs` | Live `next start` tests covering `/contact` SSR multipart POST form, `contact_flash` cookie verification (spoof blocking, HTTPS `; Secure`, mocked provider isolation from honeypot, JSON POST without cookie), no dead Copy buttons before hydration, `405`, `400` Zod `fieldErrors`, `413` streaming 16 KB cap (including 2,000-char Vietnamese multipart), `415`, `429`, no-JS `303` `#contact-result` redirect with zero PII, and production `503` |
| `tests/e2e/default-layout.spec.ts` | Phase 2 reference geometry at seven widths across OSes (font-independent geometric invariants on Linux/macOS, exact coordinates + 20 Chromium PNG snapshots from Git commit `5ebcb8c` on Windows across 5 regions) |
| `tests/e2e/reflow.spec.ts` | Text scaling at 320–1920px (100/125/150/200%), full 192-case project metadata `<dl>` overlap/bounds/breakpoint matrix, single-frame `200% → 100%` reflow checks, both themes, menu, animated disciplines, copy and no-JS mailto |
| `tests/e2e/contact-validation.spec.ts` | Draft validation, delayed 400/503/200, focus inside and outside the form and mobile drawer, in both themes |
| `tests/e2e/diagram-viewport.spec.ts` | Inline vs fullscreen architecture diagram camera isolation, selection persistence across Escape/resize/orientation, manual drag & reset |
| `tests/e2e/diagram-accessibility.spec.ts` | Architecture diagram keyboard navigation (`Home`/`End`/arrows), focus visibility, ARIA labels, fullscreen `inert` focus trap & restoration |
| `tests/e2e/project-evidence.spec.ts` | Project technical walkthrough rendering, `MobileToc` collapsible `<details>` (`< 1280px` vs `StickyToc`), Diagram toolbar `390px` touch targets, Glasses CTA single-row alignment (`1280–1440px`), `GID-402` ASCII alignment, and Study-Hub grading showcase |
| `tests/e2e/navigation-state.spec.ts` | Mobile Drawer full-viewport modal + `inert` lock (`app-shell-main`, `mobile-site-header`, `skip-to-main`), desktop resize cleanup, `/projects` & `/articles` URL filter/search sync (UTM + special chars + `Clear filters`), and Reduced-Motion Hero skipping Three.js chunk download |
| `tests/e2e/portfolio.spec.ts` | Core Playwright Chromium & `@axe-core/playwright` browser tests (`npm run test:browser` on `127.0.0.1:3105`): no-JS homepage & Contact multipart, cross-timezone `/articles` UTC hydration, spoofed vs verified `contact_flash` URL cleanup, live validation banner + Dark/Light `axe-core`, inline `390×844` `Steps → Locate`, fullscreen modal fit, cross-route drawer focus, `320px` `150%` scaling, and `0`-violation WCAG 2.1 AA audits across all 12 sitemap routes × Dark + Light |

---

## Environment Variables

Copy `.env.example` to `.env.local` for local testing, or configure in Vercel Project Settings for production:

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | Production | Canonical site origin (e.g. `https://thuannd.cv`) |
| `NEXT_PUBLIC_PROJECT_PREVIEW_MODE` | Optional | Build-time 3D preview retention switch: `auto` (default, retains 3 settled 3D scenes on capable desktops `>=1024px` fine pointer while pausing offscreen rendering; falls back to economy on mobile/low-end hardware) or `economy` (forces the 2-context release-on-scroll policy; unknown values fall back to `economy` and fail build verification) |
| `RESEND_API_KEY` | Production | Resend API key for live `/contact` email delivery |
| `CONTACT_FROM_EMAIL` | Production | Verified sender address (e.g. `Portfolio Contact <contact@thuannd.cv>`) |
| `CONTACT_TO_EMAIL` | Optional | Inbox destination for contact form messages (defaults to `profile.email`) |
| `WEB3FORMS_ACCESS_KEY` | Optional | Alternative mail forwarding provider if Resend is not set |
| `CONTACT_RATE_LIMIT_MAX` | Optional | Max valid submissions per IP per 10 minutes (defaults to `5`) |

Resend uses a fixed 120-second bucket for its idempotency key. Identical submissions in the same bucket use the same key. A retry across the boundary gets a new key even if only milliseconds have passed. An unconfirmed Resend request never triggers an automatic retry through Web3Forms.

The per-IP rate limit uses an in-memory sliding window in each server process. Restarts clear its counters and separate instances do not share a quota.

- **Local Development (`NODE_ENV !== 'production'`):** Without mail provider keys, `/api/contact` validates requests cleanly and returns a local preview confirmation without sending real emails or logging PII.
- **Production (`NODE_ENV === 'production'`):** Without mail provider keys, `/api/contact` returns HTTP `503` (`MAIL_NOT_CONFIGURED`) and directs visitors to copy/use direct `mailto:` so messages are never silently dropped.
