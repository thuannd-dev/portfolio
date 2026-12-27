'use client';

import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/+-_#<>';

interface DecoderTextProps {
  text: string;
  start?: boolean;
  delay?: number;
  className?: string;
}

export function DecoderText({
  text,
  start = true,
  delay = 0,
  className,
}: DecoderTextProps) {
  const prefersReducedMotion = useReducedMotion();
  const [rendered, setRendered] = useState(text);

  useEffect(() => {
    if (!start || prefersReducedMotion) {
      setRendered(text);
      return;
    }

    let frameId = 0;
    const chars = text.split('');
    const totalDuration = Math.min(720, Math.max(320, chars.length * 28));

    const timeoutId = setTimeout(() => {
      const startTime = performance.now();

      const step = (now: number) => {
        const progress = Math.min(1, (now - startTime) / totalDuration);
        const revealCount = Math.floor(progress * chars.length);

        const next = chars
          .map((char, idx) => {
            if (char === ' ') return ' ';
            if (idx < revealCount) return char;
            const glyphIndex = Math.floor((now / 36 + idx * 7) % GLYPHS.length);
            return GLYPHS[glyphIndex];
          })
          .join('');

        setRendered(next);

        if (progress < 1) {
          frameId = requestAnimationFrame(step);
        } else {
          setRendered(text);
        }
      };

      frameId = requestAnimationFrame(step);
    }, delay);

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      cancelAnimationFrame(frameId);
    };
  }, [text, start, delay, prefersReducedMotion]);

  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">{rendered}</span>
    </span>
  );
}
