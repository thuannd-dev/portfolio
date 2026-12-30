'use client';

import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { DiagramViewConfig } from './diagram-primitives';
import {
  computeFitDimensions,
  computeFocusPan,
  computeFocusScale,
  computeRevealDelta,
  MAX_SCALE,
  MIN_SCALE,
  parseViewBox,
  projectNodeRect,
  resolveRevealScale,
} from './diagram-geometry';

type Mode = 'diagram' | 'steps';
type Point = { x: number; y: number };
type Camera = {
  scale: number;
  pan: Point;
  intent: 'locate' | 'reveal' | 'track' | 'manual';
};

const initial: Camera = { scale: 1, pan: { x: 0, y: 0 }, intent: 'track' };

// One instance per surface. Selection lives above both cameras. Native scrolling
// stays local to the DOM, including while the inline surface is inert.
export function useDiagramCamera() {
  const [mode, setMode] = useState<Mode>('diagram');
  const [camera, setCamera] = useState(initial);
  const scrollLeft = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const reset = useCallback(() => {
    scrollLeft.current = 0;
    setCamera({ ...initial, intent: 'reveal' });
  }, []);
  const reveal = useCallback((locate = false) => {
    setMode('diagram');
    setCamera((prev) => ({ ...prev, intent: locate ? 'locate' : 'reveal' }));
  }, []);
  const zoom = useCallback((delta: number) => {
    setCamera((prev) => {
      const next = Math.round((prev.scale + delta) * 100) / 100;
      const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, next));
      return { scale, pan: scale <= 1 ? initial.pan : prev.pan, intent: 'manual' };
    });
  }, []);
  const drag = useCallback((pan: Point) => {
    setCamera((prev) => ({ ...prev, pan, intent: 'manual' }));
  }, []);

  return { camera, setCamera, mode, setMode, scrollLeft, stageRef, reset, reveal, zoom, drag };
}

export type DiagramCamera = ReturnType<typeof useDiagramCamera>;

export function recordNativeScroll(surface: DiagramCamera, el: HTMLElement) {
  const maxScroll = el.scrollWidth - el.clientWidth;
  if (maxScroll <= 0) return;
  const saved = surface.scrollLeft.current;
  // Ignore browser resize clamping when widening the viewport shrinks maxScroll below saved.
  if (saved !== null && saved > maxScroll && Math.abs(el.scrollLeft - maxScroll) <= 1) return;
  surface.scrollLeft.current = el.scrollLeft;
}

function measure(stage: HTMLElement, canvas: HTMLElement) {
  const css = getComputedStyle(stage);
  return {
    rem: parseFloat(getComputedStyle(stage.ownerDocument.documentElement).fontSize),
    width: stage.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight),
    height: stage.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom),
    originX: canvas.offsetLeft - parseFloat(css.paddingLeft) + canvas.offsetWidth / 2,
    originY: canvas.offsetTop - parseFloat(css.paddingTop) + canvas.offsetHeight / 2,
    baseWidth: canvas.offsetWidth,
    baseHeight: canvas.offsetHeight,
  };
}

function sameSize(a: ReturnType<typeof measure> | null, b: ReturnType<typeof measure>) {
  return (
    a?.width === b.width &&
    a.rem === b.rem &&
    a.height === b.height &&
    a.originX === b.originX &&
    a.originY === b.originY &&
    a.baseWidth === b.baseWidth &&
    a.baseHeight === b.baseHeight
  );
}

export function useStageLayout(
  surface: DiagramCamera,
  view: DiagramViewConfig,
  selectedId: string | null,
  fullscreen: boolean,
  active: boolean
) {
  const { camera, setCamera, scrollLeft, stageRef } = surface;
  const canvasRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<ReturnType<typeof measure> | null>(null);
  const viewBox = parseViewBox(view.viewBox);
  const fitDims =
    fullscreen && box && box.width > 0 && box.height > 0
      ? computeFitDimensions({
          stageWidth: box.width,
          stageHeight: box.height,
          viewBoxWidth: viewBox.width,
          viewBoxHeight: viewBox.height,
          paddingX: 4,
          paddingY: 4,
          maxWidth: 1160,
          constrainHeight: true,
        })
      : null;

  const fitWidth = fitDims?.width;
  const fitHeight = fitDims?.height;
  const correction = useRef<{ camera: Camera; box: typeof box; id: string } | null>(null);

  // Observe layout boxes only. CSS pan/zoom never feeds back into these sizes.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!active || !stage || !canvas) return;
    const update = () => {
      const next = measure(stage, canvas);
      setBox((prev) => (sameSize(prev, next) ? prev : next));
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [active, stageRef, view]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!active || !stage || !canvas || !box) return;
    // Steps remounts the SVG. Wait for the actual Fit dimensions, not a
    // guessed number of frames. A stale observer snapshot cannot consume Locate.
    const live = measure(stage, canvas);
    if (!sameSize(box, live)) {
      setBox(live);
      return;
    }
    const { width, height, baseWidth, baseHeight } = live;
    if (Math.min(width, height, baseWidth, baseHeight) <= 0) return;
    if (fullscreen && (fitWidth !== baseWidth || fitHeight !== baseHeight)) return;

    const native = !fullscreen && camera.scale <= 1;
    const { intent } = camera;
    if (!native) {
      stage.scrollLeft = 0;
      stage.scrollTop = 0;
    } else if (scrollLeft.current === null) {
      scrollLeft.current = stage.scrollLeft;
    } else {
      stage.scrollLeft = scrollLeft.current;
    }

    const node = view.nodes.find((n) => n.id === selectedId);
    if (!node || intent === 'manual') return;
    const el = canvas.querySelector<SVGGElement>(`[data-node-id="${node.id}"]`);
    if (!el) return;

    const last = correction.current;
    if (last?.camera === camera && last.box === box && last.id === node.id) return;

    // Include the selection outline and text, independent of CSS transforms.
    // SVG's default xMidYMid meet preserves aspect ratio even after Fit rounding.
    const bounds = el.getBBox();
    const vb = parseViewBox(view.viewBox);
    const ratio = Math.min(baseWidth / vb.width, baseHeight / vb.height);
    const params = {
      node:
        bounds.width && bounds.height
          ? { x: bounds.x, y: bounds.y, w: bounds.width, h: bounds.height }
          : node,
      viewBox: vb,
      baseWidth: vb.width * ratio,
      baseHeight: vb.height * ratio,
      originX: live.originX,
      originY: live.originY,
      stageWidth: width,
      stageHeight: height,
    };
    const locate = intent === 'locate';
    const requested = locate ? computeFocusScale(width, baseWidth, fullscreen) : camera.scale;
    const scale = resolveRevealScale(requested, params);
    const geometry = { ...params, focusScale: scale };
    const useScroll = !fullscreen && scale <= 1;
    let pan = useScroll ? initial.pan : camera.pan;
    if (locate && !useScroll) {
      pan = computeFocusPan(geometry);
    } else {
      const rect = projectNodeRect({ ...geometry, pan });
      const left = useScroll ? stage.scrollLeft : 0;
      const dx = computeRevealDelta(rect.left - left, rect.right - left, width);
      const dy = computeRevealDelta(rect.top, rect.bottom, height);
      if (useScroll) {
        stage.scrollLeft = left - dx;
        scrollLeft.current = stage.scrollLeft;
      } else {
        pan = { x: pan.x + dx, y: pan.y + dy };
      }
    }
    if (locate) el.focus({ preventScroll: true });
    if (
      intent !== 'track' ||
      scale !== camera.scale ||
      Math.abs(pan.x - camera.pan.x) > 0.1 ||
      Math.abs(pan.y - camera.pan.y) > 0.1
    ) {
      setCamera({ scale, pan, intent: 'track' });
    }
  }, [
    active,
    box,
    camera,
    fitHeight,
    fitWidth,
    fullscreen,
    scrollLeft,
    selectedId,
    setCamera,
    stageRef,
    view,
  ]);

  // Verify once after the actual CSS transition. React cleanup invalidates stale
  // callbacks on selection, resize, surface switches, unmount and manual input.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!active || !stage || !canvas || !box || !selectedId || camera.intent !== 'track') return;
    const last = correction.current;
    if (last?.camera === camera && last.box === box && last.id === selectedId) return;
    const el = canvas.querySelector<SVGGElement>(`[data-node-id="${selectedId}"]`);
    if (!el) return;
    let cancelled = false;
    const verify = () => {
      if (cancelled || !sameSize(box, measure(stage, canvas))) return;
      const r = el.getBoundingClientRect();
      const s = stage.getBoundingClientRect();
      const dx = computeRevealDelta(r.left - s.left, r.right - s.left, s.width, 2);
      const dy = computeRevealDelta(r.top - s.top, r.bottom - s.top, s.height, 2);
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 0.5) return;
      if (!fullscreen && camera.scale <= 1) {
        stage.scrollLeft -= dx;
        scrollLeft.current = stage.scrollLeft;
      } else {
        const next = { ...camera, pan: { x: camera.pan.x + dx, y: camera.pan.y + dy } };
        correction.current = { camera: next, box, id: selectedId };
        setCamera((prev) => (prev === camera ? next : prev));
      }
    };
    const animations = canvas.getAnimations();
    if (animations.length) void Promise.allSettled(animations.map((a) => a.finished)).then(verify);
    else verify();
    return () => {
      cancelled = true;
    };
  }, [active, box, camera, fullscreen, scrollLeft, selectedId, setCamera, stageRef, view]);

  // At enlarged text sizes, reserve 3rem below the projected canvas for
  // the hint and its bottom inset. Never shrink the diagram to fit a hint.
  const hasHintSpace = !fullscreen || !box || box.rem <= 16 ||
    (fitHeight !== undefined &&
      (box.height - fitHeight * camera.scale) / 2 - camera.pan.y >= 3 * box.rem);
  return { stageRef, canvasRef, fitDims, hasHintSpace };
}
