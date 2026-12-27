'use client';

import { useRef, type MouseEvent, type ReactNode } from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from 'framer-motion';
import { cn } from '@/lib/utils';

interface TiltFrameProps {
  children: ReactNode;
  chromeLabel?: string;
  badge?: string;
  className?: string;
}

export function TiltFrame({
  children,
  chromeLabel = 'preview.app',
  badge,
  className,
}: TiltFrameProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useReducedMotion();

  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const mouseX = useMotionValue(50);
  const mouseY = useMotionValue(50);

  const rotateX = useSpring(rawRotateX, { stiffness: 220, damping: 24, mass: 0.6 });
  const rotateY = useSpring(rawRotateY, { stiffness: 220, damping: 24, mass: 0.6 });

  const spotlight = useMotionTemplate`radial-gradient(360px circle at ${mouseX}% ${mouseY}%, var(--accent-glow), transparent 72%)`;

  function handleMouseMove(e: MouseEvent<HTMLDivElement>) {
    if (prefersReducedMotion || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;

    mouseX.set(xPct);
    mouseY.set(yPct);

    const normalizedX = (xPct - 50) / 50; // -1 to 1
    const normalizedY = (yPct - 50) / 50; // -1 to 1
    rawRotateY.set(normalizedX * 6.5);
    rawRotateX.set(-normalizedY * 5.5);
  }

  function handleMouseLeave() {
    rawRotateX.set(0);
    rawRotateY.set(0);
    mouseX.set(50);
    mouseY.set(50);
  }

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={cn('group relative [perspective:1200px]', className)}
    >
      {/* Subtle ambient backlight so dark project previews separate cleanly from Dark Mode background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-1 -z-10 rounded-[calc(var(--radius-lg)+4px)] bg-gradient-to-br from-[var(--accent-glow)] via-transparent to-[var(--accent-mint-glow)] opacity-70 blur-xl transition-opacity duration-300 group-hover:opacity-100"
      />

      <motion.div
        style={
          prefersReducedMotion
            ? undefined
            : {
                rotateX,
                rotateY,
                transformStyle: 'preserve-3d',
              }
        }
        className="relative overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)] ring-1 ring-inset ring-white/10 transition-colors duration-300 group-hover:border-[var(--border-accent)]"
      >
        {/* Subtle cursor-following radial glow */}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{ background: spotlight }}
        />

        {/* Minimal technical browser/device chrome bar (decorative when wrapped inside a project card link) */}
        <div
          aria-hidden="true"
          className="relative z-10 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-4 py-2.5"
        >
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-strong)] transition-colors group-hover:bg-[var(--accent-primary)]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-strong)] transition-colors group-hover:bg-[var(--accent-secondary)]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-strong)]" />
          </div>
          <span className="truncate font-mono text-[11px] tracking-wide text-[var(--text-muted)]">
            {chromeLabel}
          </span>
          {badge ? (
            <span className="hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--accent-secondary)] sm:inline-block">
              {badge}
            </span>
          ) : (
            <span className="w-8" aria-hidden="true" />
          )}
        </div>

        {/* Viewport content */}
        <div className="relative z-10 overflow-hidden bg-[#0a0c09]">{children}</div>
      </motion.div>
    </div>
  );
}
