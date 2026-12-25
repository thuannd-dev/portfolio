'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, useInView, useReducedMotion } from 'framer-motion';
import { highlightsMetrics, type MetricItem } from '@/data/metrics';

function AnimatedCounter({ item, active }: { item: MetricItem; active: boolean }) {
  const prefersReducedMotion = useReducedMotion();
  const targetText = item.value.toFixed(item.decimals ?? 0);
  const [display, setDisplay] = useState(targetText);
  const hasAnimatedRef = useRef(false);

  useEffect(() => {
    if (!active || prefersReducedMotion || hasAnimatedRef.current) {
      return;
    }

    hasAnimatedRef.current = true;
    let rafId = 0;
    const duration = 850;
    const startTime = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = item.value * eased;
      setDisplay(current.toFixed(item.decimals ?? 0));

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplay(targetText);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [active, item.decimals, item.value, prefersReducedMotion, targetText]);

  return (
    <span className="tabular-nums">
      {item.prefix ?? ''}
      {display}
      {item.suffix ?? ''}
    </span>
  );
}

export function MetricsStrip() {
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.15 });

  return (
    <section
      id="highlights"
      ref={ref}
      aria-label="Key Engineering Highlights"
      className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/45"
    >
      <div className="mx-auto grid max-w-[var(--container-max)] grid-cols-1 divide-y divide-[var(--border-subtle)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        {highlightsMetrics.map((item, idx) => (
          <motion.div
            key={item.id}
            initial={false}
            animate={inView ? { opacity: 1, y: 0 } : undefined}
            transition={{ duration: 0.45, delay: idx * 0.07, ease: [0.22, 1, 0.36, 1] }}
            className="group relative flex flex-col justify-between px-6 py-8 transition-colors duration-200 hover:bg-[var(--bg-surface-hover)]/60 md:px-8"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                {item.label}
              </span>
              <span className="font-mono text-[10px] text-[var(--accent-secondary)] opacity-70">
                0{idx + 1}
              </span>
            </div>

            <div className="mt-3 font-display text-4xl font-bold tracking-tight text-[var(--text-primary)] transition-colors group-hover:text-[var(--accent-primary)]">
              <AnimatedCounter item={item} active={inView} />
            </div>

            <p className="mt-2 font-mono text-xs leading-relaxed text-[var(--text-secondary)]">
              {item.context}
            </p>
          </motion.div>
        ))}
      </div>
    </section>
  );
}
