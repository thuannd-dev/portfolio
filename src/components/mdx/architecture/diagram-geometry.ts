export interface ViewBoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FitDimensionsParams {
  stageWidth: number;
  stageHeight: number;
  viewBoxWidth: number;
  viewBoxHeight: number;
  paddingX?: number;
  paddingY?: number;
  maxWidth?: number;
  constrainHeight: boolean;
}

export interface FitDimensionsResult {
  width: number;
  height: number;
  fitRatio: number;
}

export interface FocusPanParams {
  node: { x: number; y: number; w: number; h: number };
  viewBox: ViewBoxRect;
  baseWidth: number;
  baseHeight: number;
  stageWidth: number;
  stageHeight: number;
  focusScale: number;
  /**
   * Un-transformed center of the SVG canvas relative to the stage inner top-left.
   * Defaults to max(stageWidth, baseWidth) / 2 and max(stageHeight, baseHeight) / 2,
   * matching mx-auto / flex centering whether baseWidth overflows the stage (e.g. mobile inline min-w-[620px])
   * or sits inside it (e.g. desktop / fullscreen Fit).
   */
  originX?: number;
  originY?: number;
  edgePadding?: number;
}

export interface ProjectedNodeRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function parseViewBox(viewBox: string): ViewBoxRect {
  const parts = viewBox.trim().split(/\s+/).map(Number);
  const x = Number.isFinite(parts[0]) ? parts[0] : 0;
  const y = Number.isFinite(parts[1]) ? parts[1] : 0;
  const width = Number.isFinite(parts[2]) && parts[2] > 0 ? parts[2] : 840;
  const height = Number.isFinite(parts[3]) && parts[3] > 0 ? parts[3] : 356;
  return { x, y, width, height };
}

/**
 * Computes the base CSS pixel dimensions for the diagram SVG so that at scale = 1 ("Fit"),
 * 100% of the viewBox fits inside the stage horizontally and (when constrainHeight is true)
 * vertically without clipping any nodes.
 */
export function computeFitDimensions({
  stageWidth,
  stageHeight,
  viewBoxWidth,
  viewBoxHeight,
  paddingX = 16,
  paddingY = 16,
  maxWidth = Number.POSITIVE_INFINITY,
  constrainHeight,
}: FitDimensionsParams): FitDimensionsResult {
  const safeVbW = viewBoxWidth > 0 ? viewBoxWidth : 840;
  const safeVbH = viewBoxHeight > 0 ? viewBoxHeight : 356;
  const availW = Math.max(1, Math.min(stageWidth - paddingX, maxWidth));
  const ratioW = availW / safeVbW;

  if (!constrainHeight || stageHeight <= 0) {
    return {
      width: Math.max(120, Math.floor(safeVbW * ratioW)),
      height: Math.max(80, Math.floor(safeVbH * ratioW)),
      fitRatio: ratioW,
    };
  }

  const availH = Math.max(1, stageHeight - paddingY);
  const ratioH = availH / safeVbH;
  const fitRatio = Math.min(ratioW, ratioH);

  return {
    width: Math.max(1, Math.floor(safeVbW * fitRatio)),
    height: Math.max(1, Math.floor(safeVbH * fitRatio)),
    fitRatio,
  };
}

/**
 * Picks a readable focus zoom scale for Locate. Fullscreen diagrams use 1.6x, while narrow
 * mobile inline diagrams (whose base SVG is already wider than the stage at min-w-[620px])
 * use 1.2x so wide nodes stay crisp with comfortable horizontal and vertical margins.
 */
export function computeFocusScale(
  stageWidth: number,
  baseWidth: number,
  fullscreen: boolean
): number {
  if (!fullscreen && baseWidth > stageWidth * 1.15) {
    return 1.2;
  }
  return 1.6;
}

/**
 * Computes clamped translation offsets (in px) that center the target node inside the visible
 * stage while keeping the scaled SVG within stage edges for both centered and overflowing canvases.
 */
export function computeFocusPan({
  node,
  viewBox,
  baseWidth,
  baseHeight,
  stageWidth,
  stageHeight,
  focusScale,
  originX,
  originY,
  edgePadding = 8,
}: FocusPanParams): { x: number; y: number } {
  const safeVbW = viewBox.width > 0 ? viewBox.width : 840;
  const safeVbH = viewBox.height > 0 ? viewBox.height : 356;
  const nx = (node.x + node.w / 2 - viewBox.x) / safeVbW - 0.5;
  const ny = (node.y + node.h / 2 - viewBox.y) / safeVbH - 0.5;

  const cx = originX ?? Math.max(stageWidth, baseWidth) / 2;
  const cy = originY ?? Math.max(stageHeight, baseHeight) / 2;

  const scaledW = baseWidth * focusScale;
  const scaledH = baseHeight * focusScale;

  const rawX = stageWidth / 2 - (cx + nx * scaledW);
  const rawY = stageHeight / 2 - (cy + ny * scaledH);

  let clampedX: number;
  if (scaledW <= stageWidth - edgePadding * 2) {
    clampedX = stageWidth / 2 - cx;
  } else {
    const minPanX = stageWidth - edgePadding - (cx + scaledW / 2);
    const maxPanX = edgePadding - (cx - scaledW / 2);
    clampedX = Math.max(minPanX, Math.min(maxPanX, rawX));
  }

  let clampedY: number;
  if (scaledH <= stageHeight - edgePadding * 2) {
    clampedY = stageHeight / 2 - cy;
  } else {
    const minPanY = stageHeight - edgePadding - (cy + scaledH / 2);
    const maxPanY = edgePadding - (cy - scaledH / 2);
    clampedY = Math.max(minPanY, Math.min(maxPanY, rawY));
  }

  return {
    x: Math.round(clampedX),
    y: Math.round(clampedY),
  };
}

/**
 * Projects a node's viewBox rect into stage-inner CSS pixel coordinates after applying scale & pan.
 */
export function projectNodeRect(
  params: Omit<FocusPanParams, 'edgePadding'> & { pan: { x: number; y: number } }
): ProjectedNodeRect {
  const safeVbW = params.viewBox.width > 0 ? params.viewBox.width : 840;
  const safeVbH = params.viewBox.height > 0 ? params.viewBox.height : 356;
  const cx = params.originX ?? Math.max(params.stageWidth, params.baseWidth) / 2;
  const cy = params.originY ?? Math.max(params.stageHeight, params.baseHeight) / 2;

  const scaledW = params.baseWidth * params.focusScale;
  const scaledH = params.baseHeight * params.focusScale;

  const svgLeft = cx - scaledW / 2 + params.pan.x;
  const svgTop = cy - scaledH / 2 + params.pan.y;

  const left = svgLeft + ((params.node.x - params.viewBox.x) / safeVbW) * scaledW;
  const right = svgLeft + ((params.node.x + params.node.w - params.viewBox.x) / safeVbW) * scaledW;
  const top = svgTop + ((params.node.y - params.viewBox.y) / safeVbH) * scaledH;
  const bottom = svgTop + ((params.node.y + params.node.h - params.viewBox.y) / safeVbH) * scaledH;

  return { left, right, top, bottom };
}

export const MIN_SCALE = 0.65;
export const MAX_SCALE = 2.4;

// Navigation may need a smaller scale than the user's zoom. Preserve the
// original scale if the target already fits, including the focus margin.
export function resolveRevealScale(
  requested: number,
  {
    node,
    viewBox,
    baseWidth,
    baseHeight,
    stageWidth,
    stageHeight,
    edgePadding = 8,
  }: Omit<FocusPanParams, 'focusScale'>
): number {
  const ratio = Math.min(baseWidth / viewBox.width, baseHeight / viewBox.height);
  if (ratio <= 0 || stageWidth <= 0 || stageHeight <= 0) return requested;
  const limit = Math.min(
    (stageWidth - 2 * edgePadding) / (node.w * ratio),
    (stageHeight - 2 * edgePadding) / (node.h * ratio)
  );
  return Math.max(MIN_SCALE, Math.min(requested, MAX_SCALE, Math.floor(limit * 100) / 100));
}

// Positive means move the drawing right/down. For native scroll, invert the sign.
export function computeRevealDelta(start: number, end: number, extent: number, margin = 8): number {
  if (end - start > extent - 2 * margin) return (extent - start - end) / 2;
  if (start < margin) return margin - start;
  if (end > extent - margin) return extent - margin - end;
  return 0;
}
