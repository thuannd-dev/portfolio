import { expect, type Locator } from '@playwright/test';

// Sample the rendered SVG independently of projection math. An animation
// passing through the target for a single frame must not count as a pass.
export async function expectNodeInFrame(root: Locator, id: string, selected = true) {
  const target = root.locator(`[data-node-id="${id}"]`);
  await expect(target).toHaveAttribute('aria-pressed', String(selected));
  await expect
    .poll(
      () =>
        target.evaluate(async (el, pressed) => {
          const canvas = el.closest<HTMLElement>('[data-diagram-canvas]')!;
          const stage = el.closest<HTMLElement>('[data-diagram-stage]')!;
          await document.fonts.ready;
          let previous = '';
          for (let i = 0; i < 4; i++) {
            await new Promise(requestAnimationFrame);
            const b = el.getBoundingClientRect();
            const s = stage.getBoundingClientRect();
            const state = JSON.stringify({
              stage: [s.x, s.y, s.width, s.height],
              node: [b.x, b.y, b.width, b.height],
              focus: document.activeElement?.getAttribute('aria-label'),
              selected: el.getAttribute('aria-pressed'),
              scale: new DOMMatrix(getComputedStyle(canvas).transform).a,
              scroll: stage.scrollLeft,
            });
            if (!el.isConnected || !b.width || !b.height || !s.width || !s.height) return 'empty';
            if (el.getAttribute('aria-pressed') !== String(pressed))
              return 'selection changed: ' + state;
            if (Math.min(b.x - s.x, s.right - b.right, b.y - s.y, s.bottom - b.bottom) < -2)
              return 'clipped: ' + state;
            if (
              (previous && previous !== state) ||
              canvas.getAnimations().some((a) => a.playState === 'running')
            )
              return 'moving: ' + state;
            previous = state;
          }
          return 'inside';
        }, selected),
      { message: 'Stable bounds for ' + id, timeout: 4200 }
    )
    .toBe('inside');
}
