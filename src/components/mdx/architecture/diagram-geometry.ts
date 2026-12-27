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
  const availW = Math.max(120, Math.min(stageWidth - paddingX, maxWidth));
  const ratioW = availW / safeVbW;

  if (!constrainHeight || stageHeight <= 0) {
    return {
      width: Math.max(120, Math.floor(safeVbW * ratioW)),
      height: Math.max(80, Math.floor(safeVbH * ratioW)),
      fitRatio: ratioW,
    };
  }

  const availH = Math.max(80, stageHeight - paddingY);
  const ratioH = availH / safeVbH;
  const fitRatio = Math.min(ratioW, ratioH);

  return {
    width: Math.max(120, Math.floor(safeVbW * fitRatio)),
    height: Math.max(64, Math.floor(safeVbH * fitRatio)),
    fitRatio,
  };
}

/**
 * Computes clamped translation offsets (in px) that bring the target node's center
 * toward the center of the stage at the given focusScale.
 */
export function computeFocusPan({
  node,
  viewBox,
  baseWidth,
  baseHeight,
  stageWidth,
  stageHeight,
  focusScale,
}: FocusPanParams): { x: number; y: number } {
  const safeVbW = viewBox.width > 0 ? viewBox.width : 840;
  const safeVbH = viewBox.height > 0 ? viewBox.height : 356;
  const nx = (node.x + node.w / 2 - viewBox.x) / safeVbW - 0.5;
  const ny = (node.y + node.h / 2 - viewBox.y) / safeVbH - 0.5;

  const scaledW = baseWidth * focusScale;
  const scaledH = baseHeight * focusScale;
  const maxPanX = Math.max(0, (scaledW - stageWidth * 0.72) / 2);
  const maxPanY = Math.max(0, (scaledH - stageHeight * 0.72) / 2);

  const rawX = -nx * scaledW;
  const rawY = -ny * scaledH;

  return {
    x: Math.round(Math.max(-maxPanX, Math.min(maxPanX, rawX))),
    y: Math.round(Math.max(-maxPanY, Math.min(maxPanY, rawY))),
  };
}
