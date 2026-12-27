import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import Image from 'next/image';
import { ArrowRight, Info, Lightbulb } from 'lucide-react';
import { ArchitectureDiagram } from '@/components/mdx/architecture-diagram';
import { CodeBlock } from '@/components/mdx/code-block';
import { TiltFrame } from '@/components/ui/tilt-frame';
import { cn } from '@/lib/utils';

interface CalloutProps {
  type?: 'tip' | 'note';
  title?: string;
  children: ReactNode;
}

export function Callout({ type = 'note', title, children }: CalloutProps) {
  const Icon = type === 'tip' ? Lightbulb : Info;
  return (
    <div
      className={cn(
        'my-7 rounded-[var(--radius-md)] border p-5',
        type === 'tip'
          ? 'border-[var(--border-accent)] bg-[var(--accent-glow)]/50'
          : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
      )}
    >
      <div className="mb-2 flex items-center gap-2 compact:[overflow-wrap:anywhere] font-mono text-xs font-semibold uppercase tracking-wider text-[var(--accent-secondary)]">
        <Icon className="h-4 w-4" />
        {title ?? (type === 'tip' ? 'Engineering Tip' : 'Note')}
      </div>
      <div className="text-sm leading-relaxed text-[var(--text-secondary)] [&>p]:m-0">
        {children}
      </div>
    </div>
  );
}

interface MetricGridItem {
  label: string;
  value: string;
  detail: string;
}

export function MetricGrid({ items }: { items: MetricGridItem[] }) {
  return (
    <div className="my-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((item) => (
        <div
          key={item.label}
          className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
        >
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            {item.label}
          </p>
          <p className="mt-1.5 font-display text-2xl font-bold text-[var(--accent-primary)]">
            {item.value}
          </p>
          <p className="mt-1 font-mono text-[11px] leading-snug text-[var(--text-secondary)]">
            {item.detail}
          </p>
        </div>
      ))}
    </div>
  );
}

interface ArchStep {
  title: string;
  detail: string;
}

export function ArchitectureFlow({ steps }: { steps: ArchStep[] }) {
  return (
    <div className="my-8 grid grid-cols-1 gap-3 md:grid-cols-4">
      {steps.map((step, idx) => (
        <div
          key={step.title}
          className="relative flex flex-col justify-between rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-bold text-[var(--accent-primary)]">
              0{idx + 1}
            </span>
            {idx < steps.length - 1 && (
              <ArrowRight
                aria-hidden="true"
                className="hidden h-3.5 w-3.5 text-[var(--text-muted)] md:block"
              />
            )}
          </div>
          <h4 className="mt-3 font-display text-sm font-bold text-[var(--text-primary)]">
            {step.title}
          </h4>
          <p className="mt-1.5 font-mono text-[11px] leading-relaxed text-[var(--text-secondary)]">
            {step.detail}
          </p>
        </div>
      ))}
    </div>
  );
}

interface ShowcaseFigureProps {
  src: string;
  alt: string;
  caption?: string;
  chromeLabel?: string;
  badge?: string;
}

export function ShowcaseFigure({
  src,
  alt,
  caption,
  chromeLabel = 'workspace.app',
  badge,
}: ShowcaseFigureProps) {
  return (
    <figure className="my-9 space-y-3">
      <TiltFrame chromeLabel={chromeLabel} badge={badge}>
        <div className="relative aspect-video w-full overflow-hidden">
          <Image
            src={src}
            alt={alt}
            fill
            sizes="(max-width: 1200px) 100vw, 900px"
            className="object-cover object-top"
          />
        </div>
      </TiltFrame>
      {caption && (
        <figcaption className="text-center font-mono text-xs text-[var(--text-muted)]">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

export const mdxComponents = {
  Callout,
  MetricGrid,
  ArchitectureFlow,
  ArchitectureDiagram,
  ShowcaseFigure,
  pre: CodeBlock,
  h2: (props: ComponentPropsWithoutRef<'h2'>) => (
    <h2
      {...props}
      className="mt-12 mb-4 scroll-mt-24 font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl"
    />
  ),
  h3: (props: ComponentPropsWithoutRef<'h3'>) => (
    <h3
      {...props}
      className="mt-8 mb-3 scroll-mt-24 font-display text-xl font-semibold text-[var(--text-primary)]"
    />
  ),
  p: (props: ComponentPropsWithoutRef<'p'>) => (
    <p {...props} className="my-4 text-base leading-[1.75] text-[var(--text-secondary)]" />
  ),
  ul: (props: ComponentPropsWithoutRef<'ul'>) => (
    <ul
      {...props}
      className="my-4 list-disc space-y-2 pl-6 text-base leading-relaxed text-[var(--text-secondary)] marker:text-[var(--accent-primary)]"
    />
  ),
  ol: (props: ComponentPropsWithoutRef<'ol'>) => (
    <ol
      {...props}
      className="my-4 list-decimal space-y-2 pl-6 text-base leading-relaxed text-[var(--text-secondary)] marker:font-mono marker:text-[var(--accent-primary)]"
    />
  ),
  strong: (props: ComponentPropsWithoutRef<'strong'>) => (
    <strong {...props} className="font-semibold text-[var(--text-primary)]" />
  ),
  a: (props: ComponentPropsWithoutRef<'a'>) => (
    <a
      {...props}
      className="text-[var(--text-primary)] underline decoration-[var(--accent-primary)] underline-offset-4 transition-colors hover:text-[var(--accent-primary)]"
    />
  ),
  blockquote: (props: ComponentPropsWithoutRef<'blockquote'>) => (
    <blockquote
      {...props}
      className="my-6 border-l-2 border-[var(--accent-primary)] pl-5 italic text-[var(--text-secondary)]"
    />
  ),
  hr: () => <hr className="my-10 border-[var(--border-subtle)]" />,
};
