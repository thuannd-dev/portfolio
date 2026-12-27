'use client';

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  ListOrdered,
  LocateFixed,
  Maximize2,
  Minimize2,
  MousePointerClick,
  Move,
  Network,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useDialogFocusTrap } from '@/hooks/use-dialog-focus-trap';
import { cn } from '@/lib/utils';
import type { ProjectDiagramConfig } from './diagram-configs';
import {
  computeFitDimensions,
  computeFocusPan,
  computeFocusScale,
  parseViewBox,
} from './diagram-geometry';
import {
  BoundaryFrame,
  DiagramDefs,
  FlowEdge,
  SemanticNode,
  type DiagramNodeConfig,
  type DiagramViewConfig,
} from './diagram-primitives';

interface DiagramViewportProps {
  config: ProjectDiagramConfig;
  caption?: string;
}

type DisplayMode = 'diagram' | 'steps';

const MIN_SCALE = 0.65;
const MAX_SCALE = 2.4;
const ZOOM_STEP = 0.25;
const HOVER_LEAVE_DELAY_MS = 220;

function clampScale(next: number) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(next * 100) / 100));
}

function measureStageInnerBox(el: HTMLElement): { width: number; height: number } {
  const style = window.getComputedStyle(el);
  const padX =
    (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
  const padY =
    (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0);
  return {
    width: Math.max(0, el.clientWidth - padX),
    height: Math.max(0, el.clientHeight - padY),
  };
}

interface InteractiveSvgProps {
  view: DiagramViewConfig;
  ariaLabel: string;
  scopeId: string;
  scale: number;
  pan: { x: number; y: number };
  fullscreen: boolean;
  activeNodeId: string | null;
  selectedNodeId: string | null;
  connectedNodeIds: Set<string>;
  connectedEdgeIds: Set<string>;
  stageContainerRef?: RefObject<HTMLDivElement | null>;
  canvasContainerRef?: RefObject<HTMLDivElement | null>;
  onSelectNode: (id: string | null) => void;
  onHoverNode: (id: string | null) => void;
  onPanChange: (next: { x: number; y: number }) => void;
  onWheelZoom: (deltaY: number, ctrlOrMeta: boolean) => void;
}

function InteractiveSvgStage({
  view,
  ariaLabel,
  scopeId,
  scale,
  pan,
  fullscreen,
  activeNodeId,
  selectedNodeId,
  connectedNodeIds,
  connectedEdgeIds,
  stageContainerRef,
  canvasContainerRef,
  onSelectNode,
  onHoverNode,
  onPanChange,
  onWheelZoom,
}: InteractiveSvgProps) {
  const internalStageRef = useRef<HTMLDivElement>(null);
  const stageRef = stageContainerRef ?? internalStageRef;
  const [dragging, setDragging] = useState(false);
  const [stageBox, setStageBox] = useState<{ width: number; height: number } | null>(null);
  const suppressNextClickRef = useRef(false);
  const dragOrigin = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const canPan = fullscreen || scale > 1.01;
  const vb = useMemo(() => parseViewBox(view.viewBox), [view.viewBox]);

  // Measure live stage dimensions via ResizeObserver so fullscreen Fit fits both width & height
  useEffect(() => {
    const el = stageRef.current;
    if (!el || !fullscreen) {
      setStageBox(null);
      return;
    }

    const update = () => {
      const next = measureStageInnerBox(el);
      setStageBox((prev) =>
        prev && prev.width === next.width && prev.height === next.height ? prev : next
      );
    };

    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [fullscreen, stageRef]);

  const fitDims = useMemo(() => {
    if (!fullscreen || !stageBox || stageBox.width <= 0 || stageBox.height <= 0) {
      return null;
    }
    return computeFitDimensions({
      stageWidth: stageBox.width,
      stageHeight: stageBox.height,
      viewBoxWidth: vb.width,
      viewBoxHeight: vb.height,
      paddingX: 4,
      paddingY: 4,
      maxWidth: 1160,
      constrainHeight: true,
    });
  }, [fullscreen, stageBox, vb.height, vb.width]);

  // Register non-passive wheel listener in fullscreen (never hijack native Ctrl/Cmd browser zoom)
  useEffect(() => {
    const el = stageRef.current;
    if (!el || !fullscreen) return;

    const handleNativeWheel = (e: globalThis.WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      onWheelZoom(e.deltaY, false);
    };

    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleNativeWheel);
  }, [fullscreen, onWheelZoom, stageRef]);

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!canPan || e.button !== 0) return;
    const target = e.target as HTMLElement | SVGElement | null;
    if (target?.closest('[role="button"]')) return;

    suppressNextClickRef.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragOrigin.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: pan.x,
      originY: pan.y,
      moved: false,
    };
    setDragging(true);
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    const drag = dragOrigin.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      drag.moved = true;
    }
    onPanChange({ x: drag.originX + dx, y: drag.originY + dy });
  }

  function handlePointerUp(e: PointerEvent<HTMLDivElement>) {
    const drag = dragOrigin.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const moved = drag.moved;
    dragOrigin.current = null;
    setDragging(false);
    // Suppress the trailing synthetic click event whenever a drag occurred so panning never clears selection
    if (moved) {
      suppressNextClickRef.current = true;
    }
  }

  function handlePointerCancel(e: PointerEvent<HTMLDivElement>) {
    const drag = dragOrigin.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragOrigin.current = null;
    setDragging(false);
    suppressNextClickRef.current = true;
  }

  function handleStageClick(e: ReactMouseEvent<HTMLDivElement>) {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    const target = e.target as HTMLElement | SVGElement | null;
    if (target?.closest('[role="button"]')) return;
    onSelectNode(null);
  }

  return (
    <div
      ref={stageRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onClick={handleStageClick}
      className={cn(
        'relative select-none bg-[var(--bg-surface)]',
        fullscreen
          ? 'flex min-h-0 flex-1 items-center justify-center overflow-hidden p-2.5 sm:p-6 [@media(max-height:500px)]:p-2'
          : scale > 1.01
            ? 'overflow-hidden p-3 sm:p-5'
            : 'overflow-x-auto p-3 sm:p-5 md:overflow-hidden',
        canPan && 'touch-none',
        canPan && (dragging ? 'cursor-grabbing' : 'cursor-grab')
      )}
    >
      <div
        ref={canvasContainerRef}
        className={cn(
          'mx-auto origin-center transition-transform duration-150 ease-out',
          dragging && 'transition-none',
          fullscreen
            ? fitDims
              ? 'shrink-0'
              : 'w-full max-w-[1160px]'
            : 'w-full min-w-[620px] md:min-w-0'
        )}
        style={{
          ...(fitDims ? { width: `${fitDims.width}px`, height: `${fitDims.height}px` } : {}),
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
        }}
      >
        <svg
          role="group"
          aria-label={`${ariaLabel} — ${view.label}`}
          viewBox={view.viewBox}
          className={fitDims ? 'block h-full w-full' : 'block h-auto w-full'}
        >
          <DiagramDefs scopeId={scopeId} />
          <rect x="0" y="0" width="100%" height="100%" fill={`url(#dots-${scopeId})`} />

          {/* Architectural boundary frames */}
          {view.boundaries?.map((boundary) => (
            <BoundaryFrame key={boundary.label} boundary={boundary} />
          ))}

          {/* Flow edges */}
          {view.edges.map((edge) => {
            const highlighted = activeNodeId !== null && connectedEdgeIds.has(edge.id);
            const dimmed = activeNodeId !== null && !highlighted;
            return (
              <FlowEdge
                key={edge.id}
                edge={edge}
                scopeId={scopeId}
                highlighted={highlighted}
                dimmed={dimmed}
              />
            );
          })}

          {/* Semantic nodes */}
          {view.nodes.map((node) => {
            const isSelected = selectedNodeId === node.id;
            const isHighlighted = activeNodeId !== null && connectedNodeIds.has(node.id);
            const isDimmed = activeNodeId !== null && !isHighlighted;
            return (
              <SemanticNode
                key={node.id}
                node={node}
                selected={isSelected}
                highlighted={isHighlighted}
                dimmed={isDimmed}
                onSelect={(id) => onSelectNode(selectedNodeId === id ? null : id)}
                onHover={onHoverNode}
              />
            );
          })}
        </svg>
      </div>

      {/* Subtle pan indicator when zoomed */}
      {canPan ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/90 px-2.5 py-1 font-mono text-[10px] text-[var(--text-muted)] backdrop-blur-sm"
        >
          <Move className="h-3 w-3" />
          Drag to pan
        </div>
      ) : null}
    </div>
  );
}

interface StepsListViewProps {
  view: DiagramViewConfig;
  selectedNodeId: string | null;
  fullscreen: boolean;
  onSelectAndFocus: (node: DiagramNodeConfig) => void;
  onSelectNode: (id: string) => void;
}

function StepsListView({
  view,
  selectedNodeId,
  fullscreen,
  onSelectAndFocus,
  onSelectNode,
}: StepsListViewProps) {
  return (
    <div
      className={cn(
        'overflow-y-auto overscroll-contain bg-[var(--bg-surface)] p-4 sm:p-5',
        fullscreen ? 'flex-1' : 'max-h-[420px]'
      )}
    >
      <p className="mb-3.5 text-xs leading-relaxed text-[var(--text-secondary)]">
        {view.description}
      </p>
      <ol className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {view.nodes.map((node, idx) => {
          const isSelected = selectedNodeId === node.id;
          return (
            <li
              key={node.id}
              className={cn(
                'flex flex-col justify-between gap-2.5 rounded-[var(--radius-md)] border p-3.5 transition-colors',
                isSelected
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-glow)]/35'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/80 hover:border-[var(--border-strong)]'
              )}
            >
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectNode(node.id)}
                    aria-pressed={isSelected}
                    className="cursor-pointer text-left font-display text-sm font-bold text-[var(--text-primary)] hover:text-[var(--accent-primary)]"
                  >
                    <span className="mr-1.5 font-mono text-[11px] text-[var(--accent-secondary)] tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    {node.title}
                  </button>
                  <span className="max-w-full rounded-full bg-[var(--accent-mint-glow)] px-2 py-0.5 font-mono text-[10px] font-semibold leading-snug text-[var(--accent-secondary)]">
                    {node.detail.role}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  {node.detail.summary}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap gap-1">
                  {node.detail.tech.map((t) => (
                    <span
                      key={t}
                      className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]"
                    >
                      {t}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => onSelectAndFocus(node)}
                  className="inline-flex cursor-pointer items-center gap-1 font-mono text-[10.5px] font-semibold text-[var(--accent-primary)] hover:underline"
                >
                  <LocateFixed className="h-3 w-3" />
                  Locate
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function DiagramViewport({ config, caption }: DiagramViewportProps) {
  const reactId = useId().replace(/:/g, '');
  const prefersReducedMotion = useReducedMotion();
  const [viewIndex, setViewIndex] = useState(0);
  const [displayMode, setDisplayMode] = useState<DisplayMode>('diagram');
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [pendingLocate, setPendingLocate] = useState<{
    node: DiagramNodeConfig;
    fullscreen: boolean;
  } | null>(null);

  const hoverLeaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const expandButtonRef = useRef<HTMLButtonElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const modalCloseRef = useRef<HTMLButtonElement>(null);
  const inlineStageRef = useRef<HTMLDivElement>(null);
  const inlineCanvasRef = useRef<HTMLDivElement>(null);
  const modalStageRef = useRef<HTMLDivElement>(null);
  const modalCanvasRef = useRef<HTMLDivElement>(null);
  const inlineTabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const modalTabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    setMounted(true);
    return () => {
      if (hoverLeaveTimer.current) {
        clearTimeout(hoverLeaveTimer.current);
      }
    };
  }, []);

  // Re-center pan on viewport resize or mobile orientation change
  useEffect(() => {
    const recenter = () => {
      setPan({ x: 0, y: 0 });
    };
    window.addEventListener('orientationchange', recenter);
    window.addEventListener('resize', recenter, { passive: true });
    return () => {
      window.removeEventListener('orientationchange', recenter);
      window.removeEventListener('resize', recenter);
    };
  }, []);

  const handleHoverNode = useCallback((id: string | null) => {
    if (hoverLeaveTimer.current) {
      clearTimeout(hoverLeaveTimer.current);
      hoverLeaveTimer.current = null;
    }

    if (id !== null) {
      setHoveredNodeId(id);
      return;
    }

    hoverLeaveTimer.current = setTimeout(() => {
      setHoveredNodeId(null);
      hoverLeaveTimer.current = null;
    }, HOVER_LEAVE_DELAY_MS);
  }, []);

  const currentView = config.views[viewIndex] ?? config.views[0];
  const activeNodeId = selectedNodeId ?? hoveredNodeId;

  const { connectedNodeIds, connectedEdgeIds, inspectedNode, selectedIdx } = useMemo(() => {
    const nodeSet = new Set<string>();
    const edgeSet = new Set<string>();

    if (activeNodeId) {
      nodeSet.add(activeNodeId);
      for (const edge of currentView.edges) {
        if (edge.from === activeNodeId || edge.to === activeNodeId) {
          edgeSet.add(edge.id);
          nodeSet.add(edge.from);
          nodeSet.add(edge.to);
        }
      }
    }

    const found = activeNodeId
      ? currentView.nodes.find((n) => n.id === activeNodeId) ?? null
      : null;

    const idx = selectedNodeId
      ? currentView.nodes.findIndex((n) => n.id === selectedNodeId)
      : -1;

    return {
      connectedNodeIds: nodeSet,
      connectedEdgeIds: edgeSet,
      inspectedNode: found,
      selectedIdx: idx,
    };
  }, [activeNodeId, currentView, selectedNodeId]);

  const handleReset = useCallback(() => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleZoomIn = useCallback(() => {
    setScale((prev) => clampScale(prev + ZOOM_STEP));
  }, []);

  const handleZoomOut = useCallback(() => {
    setScale((prev) => {
      const next = clampScale(prev - ZOOM_STEP);
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }, []);

  const handleWheelZoom = useCallback((deltaY: number) => {
    const step = deltaY < 0 ? 0.15 : -0.15;
    setScale((prev) => {
      const next = clampScale(prev + step);
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }, []);

  const computePanForNode = useCallback(
    (node: DiagramNodeConfig, fullscreenMode: boolean, overrideScale?: number) => {
      const vb = parseViewBox(currentView.viewBox);
      const stageEl = fullscreenMode ? modalStageRef.current : inlineStageRef.current;
      const canvasEl = fullscreenMode ? modalCanvasRef.current : inlineCanvasRef.current;

      const inner = stageEl ? measureStageInnerBox(stageEl) : { width: 640, height: 300 };
      const stageW = inner.width > 0 ? inner.width : 640;
      const stageH = inner.height > 0 ? inner.height : 300;

      // Measure the actual pre-transform SVG wrapper box so inline min-w-[620px] matches the render coordinate system
      let baseWidth = canvasEl?.offsetWidth ?? 0;
      let baseHeight = canvasEl?.offsetHeight ?? 0;
      if (baseWidth <= 0 || baseHeight <= 0) {
        const fallbackDims = computeFitDimensions({
          stageWidth: stageW,
          stageHeight: stageH,
          viewBoxWidth: vb.width,
          viewBoxHeight: vb.height,
          paddingX: fullscreenMode ? 4 : 0,
          paddingY: fullscreenMode ? 4 : 0,
          maxWidth: fullscreenMode ? 1160 : Number.POSITIVE_INFINITY,
          constrainHeight: fullscreenMode,
        });
        baseWidth = fallbackDims.width;
        baseHeight = fallbackDims.height;
      }

      const targetScale = overrideScale ?? computeFocusScale(stageW, baseWidth, fullscreenMode);
      const targetPan = computeFocusPan({
        node,
        viewBox: vb,
        baseWidth,
        baseHeight,
        stageWidth: stageW,
        stageHeight: stageH,
        focusScale: targetScale,
      });

      return { stageEl, targetScale, targetPan };
    },
    [currentView.viewBox]
  );

  const applyNodeFocusAndPan = useCallback(
    (node: DiagramNodeConfig, fullscreenMode: boolean) => {
      const { stageEl, targetScale, targetPan } = computePanForNode(node, fullscreenMode);

      // Reset any prior native horizontal scroll on inline mobile stage before applying CSS transform pan
      if (stageEl) {
        stageEl.scrollLeft = 0;
        stageEl.scrollTop = 0;
      }

      setScale(targetScale);
      setPan(targetPan);

      const nodeEl = stageEl?.querySelector<SVGGElement>(`[data-node-id="${node.id}"]`);
      if (nodeEl && typeof nodeEl.focus === 'function') {
        nodeEl.focus({ preventScroll: true });
      }
    },
    [computePanForNode]
  );

  const focusNode = useCallback((node: DiagramNodeConfig, fullscreenMode: boolean) => {
    setDisplayMode('diagram');
    setSelectedNodeId(node.id);
    setPendingLocate({ node, fullscreen: fullscreenMode });
  }, []);

  // Wait until diagram stage is mounted & measured before panning + moving keyboard focus to the node
  useEffect(() => {
    if (!pendingLocate || displayMode !== 'diagram') return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        applyNodeFocusAndPan(pendingLocate.node, pendingLocate.fullscreen);
        setPendingLocate(null);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [applyNodeFocusAndPan, displayMode, pendingLocate]);

  const stepNode = useCallback(
    (delta: number, fullscreenMode: boolean) => {
      const total = currentView.nodes.length;
      if (total === 0) return;
      const nextIdx =
        selectedIdx < 0
          ? delta > 0
            ? 0
            : total - 1
          : (selectedIdx + delta + total) % total;
      const nextNode = currentView.nodes[nextIdx];
      setSelectedNodeId(nextNode.id);

      // When zoomed in, keep the newly stepped node inside the viewport without stealing button focus
      if (displayMode === 'diagram' && scale > 1.01) {
        const { stageEl, targetPan } = computePanForNode(nextNode, fullscreenMode, scale);
        if (stageEl) {
          const nodeEl = stageEl.querySelector<SVGGElement>(`[data-node-id="${nextNode.id}"]`);
          const stageRect = stageEl.getBoundingClientRect();
          const nodeRect = nodeEl?.getBoundingClientRect();
          const outOfView =
            !nodeRect ||
            nodeRect.left < stageRect.left + 4 ||
            nodeRect.right > stageRect.right - 4 ||
            nodeRect.top < stageRect.top + 4 ||
            nodeRect.bottom > stageRect.bottom - 4;
          if (outOfView) {
            setPan(targetPan);
          }
        }
      }
    },
    [computePanForNode, currentView.nodes, displayMode, scale, selectedIdx]
  );

  const handleSwitchView = useCallback((idx: number) => {
    if (hoverLeaveTimer.current) {
      clearTimeout(hoverLeaveTimer.current);
      hoverLeaveTimer.current = null;
    }
    setViewIndex(idx);
    setSelectedNodeId(null);
    setHoveredNodeId(null);
    setScale(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleTabKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLButtonElement>, idx: number, fullscreenMode: boolean) => {
      const count = config.views.length;
      if (count <= 1) return;
      let nextIdx: number | null = null;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % count;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + count) % count;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = count - 1;

      if (nextIdx !== null) {
        e.preventDefault();
        handleSwitchView(nextIdx);
        const refs = fullscreenMode ? modalTabRefs : inlineTabRefs;
        refs.current[nextIdx]?.focus();
      }
    },
    [config.views.length, handleSwitchView]
  );

  const closeFullscreen = useCallback(() => {
    setIsFullscreen(false);
    setScale(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const openFullscreen = useCallback(() => {
    setIsFullscreen(true);
    // Always open at Fit (100%) on both desktop and mobile so edges are never cropped
    setScale(1);
    setPan({ x: 0, y: 0 });
  }, []);

  // Fullscreen modal focus trap, Escape close, inert background & focus return
  useDialogFocusTrap({
    isOpen: isFullscreen,
    containerRef: modalRef,
    onClose: closeFullscreen,
    initialFocusRef: modalCloseRef,
    returnFocusRef: expandButtonRef,
    backgroundElementId: 'app-shell-root',
  });

  // Fullscreen zoom shortcuts (strictly ignoring Ctrl / Cmd / Alt so native browser zoom still works)
  useEffect(() => {
    if (!isFullscreen || displayMode !== 'diagram') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === '-') {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === '0') {
        e.preventDefault();
        handleReset();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [displayMode, isFullscreen, handleZoomIn, handleZoomOut, handleReset]);

  const zoomPercent = Math.round(scale * 100);

  const renderToolbar = (fullscreen: boolean) => (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3.5 py-2 sm:px-4 [@media(max-height:500px)]:py-1.5">
      {/* Left: View tabs or view label */}
      <div className="flex flex-wrap items-center gap-2">
        {config.views.length > 1 ? (
          <div
            role="tablist"
            aria-label="Architecture views"
            className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
          >
            {config.views.map((v, idx) => {
              const active = idx === viewIndex;
              return (
                <button
                  key={v.id}
                  ref={(el) => {
                    if (fullscreen) {
                      modalTabRefs.current[idx] = el;
                    } else {
                      inlineTabRefs.current[idx] = el;
                    }
                  }}
                  id={`${reactId}-${fullscreen ? 'modal-' : ''}tab-${v.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={`${reactId}-${fullscreen ? 'modal-' : ''}panel-${v.id}`}
                  tabIndex={active ? 0 : -1}
                  onClick={() => handleSwitchView(idx)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx, fullscreen)}
                  className={cn(
                    'cursor-pointer rounded-full px-3 py-1 font-mono text-[11px] font-medium transition-colors',
                    active
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {v.label}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-[var(--accent-primary)]"
            />
            <span className="font-mono text-[11px] tracking-wide text-[var(--text-secondary)]">
              {currentView.label}
            </span>
          </div>
        )}
      </div>

      {/* Right: Diagram/Steps toggle + Zoom + Fullscreen controls */}
      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
        {/* Display mode toggle: Diagram vs Steps */}
        <div
          role="group"
          aria-label="Diagram display mode"
          className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
        >
          <button
            type="button"
            aria-pressed={displayMode === 'diagram'}
            onClick={() => setDisplayMode('diagram')}
            className={cn(
              'inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11px] font-medium transition-colors sm:h-6',
              displayMode === 'diagram'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <Network className="h-3 w-3" />
            <span>Diagram</span>
          </button>
          <button
            type="button"
            aria-pressed={displayMode === 'steps'}
            onClick={() => setDisplayMode('steps')}
            className={cn(
              'inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11px] font-medium transition-colors sm:h-6',
              displayMode === 'steps'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <ListOrdered className="h-3 w-3" />
            <span>Steps</span>
          </button>
        </div>

        {displayMode === 'diagram' ? (
          <div className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={scale <= MIN_SCALE}
              aria-label="Zoom out diagram"
              title="Zoom out (-)"
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40 sm:h-7 sm:w-7 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleReset}
              aria-label="Fit diagram to frame (100%)"
              title="Fit to screen (0)"
              className="min-w-[46px] cursor-pointer rounded-full px-1.5 py-1 text-center text-[10.5px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-hover)]"
            >
              {scale === 1 && pan.x === 0 && pan.y === 0 ? 'Fit' : `${zoomPercent}%`}
            </button>
            <button
              type="button"
              onClick={handleZoomIn}
              disabled={scale >= MAX_SCALE}
              aria-label="Zoom in diagram"
              title="Zoom in (+)"
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40 sm:h-7 sm:w-7 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        {displayMode === 'diagram' && (scale !== 1 || pan.x !== 0 || pan.y !== 0) ? (
          <button
            type="button"
            onClick={handleReset}
            aria-label="Reset zoom and pan"
            title="Fit to screen"
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] sm:h-7 sm:w-7 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        ) : null}

        <button
          ref={fullscreen ? modalCloseRef : expandButtonRef}
          type="button"
          onClick={() => (fullscreen ? closeFullscreen() : openFullscreen())}
          aria-label={fullscreen ? 'Close fullscreen diagram' : 'Expand diagram fullscreen'}
          title={fullscreen ? 'Close (Esc)' : 'Expand fullscreen'}
          className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-[11px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] sm:h-7 sm:px-2.5 [@media(pointer:coarse)]:h-10"
        >
          {fullscreen ? (
            <>
              <Minimize2 className="h-3.5 w-3.5" />
              <span>Close</span>
            </>
          ) : (
            <>
              <Maximize2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Expand</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  const renderInspector = (fullscreen: boolean) => (
    <div
      className={cn(
        'flex flex-col overflow-y-auto overscroll-contain border-t border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/85 px-4 py-3',
        fullscreen
          ? 'min-h-[120px] max-h-[34vh] shrink-0 sm:h-[126px] sm:max-h-none [@media(max-height:500px)]:h-auto [@media(max-height:500px)]:min-h-0 [@media(max-height:500px)]:max-h-[88px] [@media(max-height:500px)]:py-2'
          : 'h-[172px] sm:h-[136px]'
      )}
    >
      <div className="my-auto flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <AnimatePresence mode="wait" initial={false}>
            {inspectedNode ? (
              <motion.div
                key={inspectedNode.id}
                initial={prefersReducedMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
                className="min-w-0 space-y-1.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm font-bold leading-tight text-[var(--text-primary)]">
                    {inspectedNode.title}
                  </span>
                  <span className="rounded-full bg-[var(--accent-mint-glow)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-secondary)]">
                    {inspectedNode.detail.role}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)] sm:line-clamp-2">
                  {inspectedNode.detail.summary}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {inspectedNode.detail.tech.map((t) => (
                    <span
                      key={t}
                      className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </motion.div>
            ) : (
              <motion.div
                key={`idle-${currentView.id}`}
                initial={prefersReducedMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
                className="space-y-1.5"
              >
                <p className="text-xs leading-relaxed text-[var(--text-secondary)] sm:line-clamp-2">
                  {currentView.description}
                </p>
                <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-[var(--text-muted)]">
                  <MousePointerClick className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                  Click any node or switch to Steps · Expand to zoom &amp; pan
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Keep stepping controls mounted outside AnimatePresence so keyboard focus stays on Next/Previous */}
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {selectedNodeId && inspectedNode ? (
            <>
              <button
                type="button"
                onClick={() => stepNode(-1, fullscreen)}
                aria-label="Previous component"
                title="Previous component"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-0.5 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                {selectedIdx + 1}/{currentView.nodes.length}
              </span>
              <button
                type="button"
                onClick={() => stepNode(1, fullscreen)}
                aria-label="Next component"
                title="Next component"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)]"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => focusNode(inspectedNode, fullscreen)}
                aria-label={`Zoom to ${inspectedNode.title}`}
                title="Zoom to selected component"
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 font-mono text-[10px] text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
              >
                <LocateFixed className="h-3 w-3" />
                Focus
              </button>
              <button
                type="button"
                onClick={() => setSelectedNodeId(null)}
                aria-label="Clear selected component"
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 font-mono text-[10px] text-[var(--text-muted)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3 w-3" />
                Clear
              </button>
            </>
          ) : !inspectedNode ? (
            <button
              type="button"
              onClick={() => stepNode(1, fullscreen)}
              className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 self-start rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 font-mono text-[10.5px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] sm:self-auto"
            >
              Step through ({currentView.nodes.length})
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );

  const renderMainBody = (fullscreen: boolean) => {
    const activeBody = (
      <>
        {displayMode === 'diagram' ? (
          <InteractiveSvgStage
            view={currentView}
            ariaLabel={config.ariaLabel}
            scopeId={`${reactId}-${fullscreen ? 'modal' : 'inline'}`}
            scale={scale}
            pan={pan}
            fullscreen={fullscreen}
            activeNodeId={activeNodeId}
            selectedNodeId={selectedNodeId}
            connectedNodeIds={connectedNodeIds}
            connectedEdgeIds={connectedEdgeIds}
            stageContainerRef={fullscreen ? modalStageRef : inlineStageRef}
            canvasContainerRef={fullscreen ? modalCanvasRef : inlineCanvasRef}
            onSelectNode={setSelectedNodeId}
            onHoverNode={handleHoverNode}
            onPanChange={setPan}
            onWheelZoom={handleWheelZoom}
          />
        ) : (
          <StepsListView
            view={currentView}
            selectedNodeId={selectedNodeId}
            fullscreen={fullscreen}
            onSelectNode={(id) => setSelectedNodeId(id)}
            onSelectAndFocus={(node) => focusNode(node, fullscreen)}
          />
        )}

        {displayMode === 'diagram' ? renderInspector(fullscreen) : null}
      </>
    );

    if (config.views.length <= 1) {
      return (
        <div className={cn('flex min-h-0 flex-col', fullscreen && 'flex-1')}>
          {activeBody}
        </div>
      );
    }

    return (
      <>
        {config.views.map((v, idx) => {
          const isCurrent = idx === viewIndex;
          const panelId = `${reactId}-${fullscreen ? 'modal-' : ''}panel-${v.id}`;
          const tabId = `${reactId}-${fullscreen ? 'modal-' : ''}tab-${v.id}`;

          return (
            <div
              key={v.id}
              role="tabpanel"
              id={panelId}
              aria-labelledby={tabId}
              hidden={!isCurrent}
              className={cn(
                isCurrent ? 'flex min-h-0 flex-col' : 'hidden',
                isCurrent && fullscreen && 'flex-1'
              )}
            >
              {isCurrent ? activeBody : null}
            </div>
          );
        })}
      </>
    );
  };

  return (
    <figure className="my-9 space-y-3">
      <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
        {renderToolbar(false)}
        {renderMainBody(false)}

        {/* Non-JS fallback component summary */}
        <noscript>
          <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-4">
            <p className="mb-2 font-mono text-xs font-semibold text-[var(--text-primary)]">
              Architecture Components ({currentView.label})
            </p>
            <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
              {currentView.nodes.map((node) => (
                <li key={node.id}>
                  <strong className="text-[var(--text-primary)]">{node.title}:</strong>{' '}
                  {node.detail.summary}
                </li>
              ))}
            </ul>
          </div>
        </noscript>
      </div>

      {caption ? (
        <figcaption className="text-center font-mono text-xs text-[var(--text-muted)]">
          {caption}
        </figcaption>
      ) : null}

      {/* Fullscreen Lightbox Modal */}
      {mounted && isFullscreen
        ? createPortal(
            <div
              onClick={closeFullscreen}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-md sm:p-6"
            >
              <div
                ref={modalRef}
                role="dialog"
                aria-modal="true"
                aria-label={`${config.ariaLabel} (Fullscreen)`}
                tabIndex={-1}
                onClick={(e) => e.stopPropagation()}
                className="flex h-[90vh] w-[95vw] max-w-[1440px] flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
              >
                {renderToolbar(true)}
                {renderMainBody(true)}
              </div>
            </div>,
            document.body
          )
        : null}
    </figure>
  );
}
