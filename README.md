# Full-Stack Software Engineer Portfolio

A fast, high-contrast Full-Stack Software Engineer portfolio built with **Next.js 15 (App Router)**, **TypeScript**, **Tailwind CSS v4**, **Framer Motion**, **Three.js (custom GLSL)**, and **MDX + Shiki**.

## Highlights

- **Obsidian + Electric Lime / Mint Design System** — Dark Mode by default with instant Light Mode toggle (`next-themes`).
- **Vertical Sidebar Navigation** — Fixed desktop rail with scroll-spy active indicators, custom monogram, social links, and mobile slide-over drawer.
- **Lightweight 3D Hero** — Custom Three.js GLSL displacement sphere loaded client-side only (`ssr: false`), pauses off-screen via `IntersectionObserver`, and respects `prefers-reduced-motion`.
- **2.5D Interactive Project Previews** — Mouse-tilt frames with spotlight borders supporting both UI mockups and backend architecture diagrams.
- **MDX Case Studies & Engineering Blog** — Drop `.mdx` files into `content/projects/` or `content/articles/` for automatic routing, Shiki dual-theme syntax highlighting, copy-code buttons, and sticky table of contents.
- **Recruiter-First Home Layout** — Availability badge, downloadable CV, animated engineering highlights strip, interactive tech stack rows, and filterable experience/education timeline.

## Quick Start

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Personalizing Your Content (5-Minute Swap)

All sample SWE data is intentionally separated from UI code:

1. **Personal Info & Links:** Edit `src/data/profile.ts` (name, monogram, tagline, email, GitHub, LinkedIn, bio).
2. **HR Highlights / Metrics:** Edit `src/data/metrics.ts` (GPA, projects, test coverage, latency).
3. **Skills & Stack:** Edit `src/data/skills.ts`.
4. **Experience & Education:** Edit `src/data/experience.ts`.
5. **Uses / Tools:** Edit `src/data/uses.ts`.
6. **Projects & Articles:** Add or edit `.mdx` files in `content/projects/` and `content/articles/`.
7. **CV & Images:** Replace `public/resume.pdf` and images in `public/images/`.

## Enabling Live Contact Form Emails

Copy `.env.example` to `.env.local` and set **either**:

- `RESEND_API_KEY` (Recommended — free 3,000 emails/month at [resend.com](https://resend.com)), **or**
- `WEB3FORMS_ACCESS_KEY` (Free forwarding at [web3forms.com](https://web3forms.com)).

Without an API key, `/contact` runs cleanly in demo validation mode for local preview.

## Deployment (Vercel)

Push this folder to GitHub, import the repository in [Vercel](https://vercel.com), add `NEXT_PUBLIC_SITE_URL` and `RESEND_API_KEY` in Environment Variables, and deploy.
