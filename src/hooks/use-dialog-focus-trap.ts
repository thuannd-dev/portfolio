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
  backgroundElementIds?: readonly string[];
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
 * - Moves initial focus inside the dialog BEFORE marking background regions `inert` + `aria-hidden="true"`
 * - Preserves and restores each background element's prior `inert` / `aria-hidden` state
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
  backgroundElementIds,
}: UseDialogFocusTrapOptions) {
  useEffect(() => {
    if (!isOpen) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const capturedReturnTarget = returnFocusRef?.current ?? previouslyFocused;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusDialog = () => {
      const container = containerRef.current;
      if (!container) return false;
      const target = initialFocusRef?.current ?? getFocusableElements(container)[0] ?? container;
      target.focus();
      return true;
    };

    // Move focus inside the dialog BEFORE applying inert/aria-hidden to any ancestor containing previouslyFocused
    const focusedImmediately = focusDialog();

    const savedBackgrounds: Array<{
      el: HTMLElement;
      hadInert: boolean;
      prevAriaHidden: string | null;
    }> = [];

    if (backgroundElementIds) {
      for (const id of backgroundElementIds) {
        const el = document.getElementById(id);
        if (!el) continue;
        savedBackgrounds.push({
          el,
          hadInert: el.hasAttribute('inert'),
          prevAriaHidden: el.getAttribute('aria-hidden'),
        });
        el.setAttribute('inert', '');
        el.setAttribute('aria-hidden', 'true');
      }
    }

    const focusRaf = focusedImmediately
      ? null
      : requestAnimationFrame(() => {
          focusDialog();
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
      if (focusRaf !== null) {
        cancelAnimationFrame(focusRaf);
      }
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;

      for (const { el, hadInert, prevAriaHidden } of savedBackgrounds) {
        if (!hadInert) {
          el.removeAttribute('inert');
        }
        if (prevAriaHidden === null) {
          el.removeAttribute('aria-hidden');
        } else {
          el.setAttribute('aria-hidden', prevAriaHidden);
        }
      }

      const shouldSkipReturn = Boolean(skipReturnFocusRef?.current);
      if (skipReturnFocusRef) {
        skipReturnFocusRef.current = false;
      }

      if (
        !shouldSkipReturn &&
        capturedReturnTarget &&
        capturedReturnTarget.isConnected &&
        typeof capturedReturnTarget.focus === 'function'
      ) {
        requestAnimationFrame(() => {
          if (capturedReturnTarget.isConnected) {
            capturedReturnTarget.focus();
          }
        });
      }
    };
  }, [
    backgroundElementIds,
    containerRef,
    initialFocusRef,
    isOpen,
    onClose,
    returnFocusRef,
    skipReturnFocusRef,
  ]);
}
