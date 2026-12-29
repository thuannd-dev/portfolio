import { expect, type Locator } from '@playwright/test';

// Read every node before a click/scroll can change the frame. The camera's
// projection math is deliberately not used as an oracle for rendered geometry.
export async function expectFullscreenFit(dialog: Locator, expectedIds: string[]) {
  const stage = dialog.locator('[data-diagram-stage]:visible');
  await expect(stage).toHaveCount(1);
  await expect.poll(() => stage.evaluate(async (el, ids) => {
    await document.fonts.ready;
    const modal = el.closest<HTMLElement>('[role=dialog]')!;
    const canvas = el.querySelector<HTMLElement>('[data-diagram-canvas]')!;
    let previous = '';
    for (let i = 0; i < 4; i++) {
      await new Promise(requestAnimationFrame);
      if (!el.isConnected) return 'detached';
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const h = el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      const w = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      if (!(h > 0 && w > 0 && canvas.offsetHeight && canvas.offsetWidth)) return 'empty stage';
      if (modal.scrollHeight > modal.clientHeight || modal.scrollWidth > modal.clientWidth) {
        return 'dialog overflow';
      }
      const clip = {
        left: Math.max(0, rect.left), right: Math.min(innerWidth, rect.right),
        top: Math.max(0, rect.top), bottom: Math.min(innerHeight, rect.bottom),
      };
      for (let p = el.parentElement; p; p = p.parentElement) {
        const box = p.getBoundingClientRect();
        const css = getComputedStyle(p);
        if (css.overflowX !== 'visible') {
          clip.left = Math.max(clip.left, box.left);
          clip.right = Math.min(clip.right, box.right);
        }
        if (css.overflowY !== 'visible') {
          clip.top = Math.max(clip.top, box.top);
          clip.bottom = Math.min(clip.bottom, box.bottom);
        }
      }
      const nodes = [...el.querySelectorAll<SVGGElement>('[data-node-id]')];
      const rendered = nodes.map(node => node.dataset.nodeId).sort();
      if (JSON.stringify(rendered) !== JSON.stringify(ids)) return 'wrong nodes: ' + rendered;
      const bounds = [];
      for (const node of nodes) {
        const r = node.getBoundingClientRect();
        const id = node.dataset.nodeId;
        if (!(r.width > 0 && r.height > 0 && r.left >= clip.left && r.top >= clip.top &&
            r.right <= clip.right && r.bottom <= clip.bottom)) return 'clipped ' + id;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!hit || !node.contains(hit)) return 'unreachable ' + id;
        bounds.push([r.x, r.y, r.width, r.height]);
      }
      const state = JSON.stringify([clip, bounds, getComputedStyle(canvas).transform]);
      if ((previous && previous !== state) || canvas.getAnimations().some(a => a.playState === 'running')) {
        return 'moving';
      }
      previous = state;
    }
    return 'fit';
  }, [...expectedIds].sort())).toBe('fit');
}
