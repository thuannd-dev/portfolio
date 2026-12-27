'use client';

import { useEffect, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

interface UseDialogFocusTrapOptions {
  isOpen: boolean;
  containerRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  initialFocusRef?: RefObject<HTMLElement | null>;
  returnFocusRef?: RefObject<HTMLElement | null>;
  skipReturnFocusRef?: RefObject<boolean>;
  backgroundElementId?: string;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => {
      if (el.getAttribute('aria-hidden') === 'true') return false;
      const style = window.getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden';
    }
  );
}

/**
 * Manages modal dialog accessibility:
 * - Locks body scroll
 * - Marks background region `inert` + `aria-hidden="true"`
 * - Moves initial focus inside the dialog
 * - Traps Tab / Shift+Tab within the dialog
 * - Closes on Escape and restores focus to the triggering element
 */
export function useDialogFocusTrap({
  isOpen,
  containerRef,
  onClose,
  initialFocusRef,
  returnFocusRef,
  skipReturnFocusRef,
  backgroundElementId,
}: UseDialogFocusTrapOptions) {
  useEffect(() => {
    if (!isOpen) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const capturedReturnTarget = returnFocusRef?.current ?? previouslyFocused;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const bgEl = backgroundElementId
      ? document.getElementById(backgroundElementId)
      : null;

    if (bgEl) {
      bgEl.setAttribute('inert', '');
      bgEl.setAttribute('aria-hidden', 'true');
    }

    const focusRaf = requestAnimationFrame(() => {
      const container = containerRef.current;
      if (!container) return;
      const target = initialFocusRef?.current ?? getFocusableElements(container)[0] ?? container;
      target.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== 'Tab') return;
      const container = containerRef.current;
      if (!container) return;

      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (!active || !container.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }

      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      cancelAnimationFrame(focusRaf);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;

      if (bgEl) {
        bgEl.removeAttribute('inert');
        bgEl.removeAttribute('aria-hidden');
      }

      const shouldSkipReturn = Boolean(skipReturnFocusRef?.current);
      if (skipReturnFocusRef) {
        skipReturnFocusRef.current = false;
      }

      if (!shouldSkipReturn && capturedReturnTarget && typeof capturedReturnTarget.focus === 'function') {
        requestAnimationFrame(() => capturedReturnTarget.focus());
      }
    };
  }, [
    backgroundElementId,
    containerRef,
    initialFocusRef,
    isOpen,
    onClose,
    returnFocusRef,
    skipReturnFocusRef,
  ]);
}
