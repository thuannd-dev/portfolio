'use client';

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Maximize2,
  Minimize2,
  MousePointerClick,
  Move,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ProjectDiagramConfig } from './diagram-configs';
import {
  BoundaryFrame,
  DiagramDefs,
  FlowEdge,
  SemanticNode,
  type DiagramViewConfig,
} from './diagram-primitives';

interface DiagramViewportProps {
  config: ProjectDiagramConfig;
  caption?: string;
}

const MIN_SCALE = 0.65;
const MAX_SCALE = 2.4;
const ZOOM_STEP = 0.25;
const HOVER_LEAVE_DELAY_MS = 220;

function clampScale(next: number) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(next * 100) / 100));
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
  onSelectNode,
  onHoverNode,
  onPanChange,
  onWheelZoom,
}: InteractiveSvgProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const canPan = fullscreen || scale > 1.01;

  // Register non-passive wheel listener so Ctrl+Wheel (inline) & Wheel (fullscreen) zoom cleanly
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const handleNativeWheel = (e: globalThis.WheelEvent) => {
      if (fullscreen || e.ctrlKey || e.metaKey) {
        e.preventDefault();
        onWheelZoom(e.deltaY, e.ctrlKey || e.metaKey);
      }
    };

    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleNativeWheel);
  }, [fullscreen, onWheelZoom]);

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!canPan || e.button !== 0) return;
    // Allow direct click on nodes without initiating drag immediately
    const target = e.target as HTMLElement | SVGElement | null;
    if (target?.closest('[role="button"]')) return;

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
    if (!moved) {
      onSelectNode(null);
    }
  }

  return (
    <div
      ref={stageRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onClick={() => onSelectNode(null)}
      className={cn(
        'relative select-none bg-[var(--bg-surface)]',
        fullscreen
          ? 'flex flex-1 items-center justify-center overflow-hidden p-4 sm:p-8'
          : scale > 1.01
            ? 'overflow-hidden p-3 sm:p-5'
            : 'overflow-x-auto md:overflow-hidden p-3 sm:p-5',
        canPan && (dragging ? 'cursor-grabbing' : 'cursor-grab')
      )}
    >
      <div
        className={cn(
          'mx-auto origin-center transition-transform duration-150 ease-out',
          dragging && 'transition-none',
          fullscreen ? 'w-full max-w-[1160px]' : 'w-full min-w-[620px] md:min-w-0'
        )}
        style={{
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
        }}
      >
        <svg
          role="img"
          aria-label={`${ariaLabel} — ${view.label}`}
          viewBox={view.viewBox}
          className="block h-auto w-full"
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
      {canPan && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/90 px-2.5 py-1 font-mono text-[10px] text-[var(--text-muted)] backdrop-blur-sm"
        >
          <Move className="h-3 w-3" />
          Drag to pan
        </div>
      )}
    </div>
  );
}

export function DiagramViewport({ config, caption }: DiagramViewportProps) {
  const reactId = useId().replace(/:/g, '');
  const prefersReducedMotion = useReducedMotion();
  const [viewIndex, setViewIndex] = useState(0);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const hoverLeaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setMounted(true);
    return () => {
      if (hoverLeaveTimer.current) {
        clearTimeout(hoverLeaveTimer.current);
      }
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

    // Delay clearing hover so sweeping across gaps between nodes transitions A -> B without flashing Idle
    hoverLeaveTimer.current = setTimeout(() => {
      setHoveredNodeId(null);
      hoverLeaveTimer.current = null;
    }, HOVER_LEAVE_DELAY_MS);
  }, []);

  const currentView = config.views[viewIndex] ?? config.views[0];
  const activeNodeId = selectedNodeId ?? hoveredNodeId;

  const { connectedNodeIds, connectedEdgeIds, inspectedNode } = useMemo(() => {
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

    return {
      connectedNodeIds: nodeSet,
      connectedEdgeIds: edgeSet,
      inspectedNode: found,
    };
  }, [activeNodeId, currentView]);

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

  const toggleFullscreen = useCallback((open: boolean) => {
    setIsFullscreen(open);
    const isNarrowMobile =
      open && typeof window !== 'undefined' && window.innerWidth < 640;
    setScale(isNarrowMobile ? 1.5 : 1);
    setPan({ x: 0, y: 0 });
  }, []);

  // Fullscreen keyboard shortcuts & body scroll lock
  useEffect(() => {
    if (!isFullscreen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        toggleFullscreen(false);
      } else if (e.key === '+' || e.key === '=') {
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
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen, toggleFullscreen, handleZoomIn, handleZoomOut, handleReset]);

  const zoomPercent = Math.round(scale * 100);

  const renderToolbar = (fullscreen: boolean) => (
    <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5 sm:px-4">
      {/* Left: View tabs or filename */}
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
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSwitchView(idx)}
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

      {/* Right: Zoom & Fullscreen controls */}
      <div className="flex items-center gap-1 font-mono text-[11px]">
        <div className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={scale <= MIN_SCALE}
            aria-label="Zoom out diagram"
            title="Zoom out (-)"
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleReset}
            aria-label="Reset zoom to 100%"
            title="Reset view (0)"
            className="min-w-[44px] cursor-pointer rounded-full px-1.5 py-0.5 text-center text-[10.5px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-hover)]"
          >
            {zoomPercent}%
          </button>
          <button
            type="button"
            onClick={handleZoomIn}
            disabled={scale >= MAX_SCALE}
            aria-label="Zoom in diagram"
            title="Zoom in (+)"
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>

        {(scale !== 1 || pan.x !== 0 || pan.y !== 0) && (
          <button
            type="button"
            onClick={handleReset}
            aria-label="Reset zoom and pan"
            title="Reset view"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => toggleFullscreen(!fullscreen)}
          aria-label={fullscreen ? 'Exit fullscreen diagram' : 'Expand diagram fullscreen'}
          title={fullscreen ? 'Close (Esc)' : 'Expand fullscreen'}
          className={cn(
            'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold transition-colors',
            fullscreen
              ? 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]'
              : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]'
          )}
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
          ? 'min-h-[144px] max-h-[36vh] shrink-0 sm:h-[120px] sm:max-h-none'
          : 'h-[164px] sm:h-[132px]'
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        {inspectedNode ? (
          <motion.div
            key={inspectedNode.id}
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.14, ease: 'easeOut' }}
            className="my-auto flex items-start justify-between gap-3"
          >
            <div className="min-w-0 space-y-1.5">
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
            </div>

            {selectedNodeId && (
              <button
                type="button"
                onClick={() => setSelectedNodeId(null)}
                aria-label="Clear selected component"
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[10px] text-[var(--text-muted)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3 w-3" />
                Clear
              </button>
            )}
          </motion.div>
        ) : (
          <motion.div
            key={`idle-${currentView.id}`}
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.14, ease: 'easeOut' }}
            className="my-auto space-y-2"
          >
            <p className="text-xs leading-relaxed text-[var(--text-secondary)] sm:line-clamp-2">
              {currentView.description}
            </p>
            <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-[var(--text-muted)]">
              <MousePointerClick className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
              Hover or click any node to inspect · Expand to zoom &amp; pan
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  return (
    <figure className="my-9 space-y-3">
      <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
        {renderToolbar(false)}

        <InteractiveSvgStage
          view={currentView}
          ariaLabel={config.ariaLabel}
          scopeId={`${reactId}-inline`}
          scale={scale}
          pan={pan}
          fullscreen={false}
          activeNodeId={activeNodeId}
          selectedNodeId={selectedNodeId}
          connectedNodeIds={connectedNodeIds}
          connectedEdgeIds={connectedEdgeIds}
          onSelectNode={setSelectedNodeId}
          onHoverNode={handleHoverNode}
          onPanChange={setPan}
          onWheelZoom={handleWheelZoom}
        />

        {renderInspector(false)}
      </div>

      {caption && (
        <figcaption className="text-center font-mono text-xs text-[var(--text-muted)]">
          {caption}
        </figcaption>
      )}

      {/* Fullscreen Lightbox Modal */}
      {mounted &&
        isFullscreen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${config.ariaLabel} (Fullscreen)`}
            onClick={() => toggleFullscreen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-md sm:p-6"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex h-[90vh] w-[95vw] max-w-[1440px] flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
            >
              {renderToolbar(true)}

              <InteractiveSvgStage
                view={currentView}
                ariaLabel={config.ariaLabel}
                scopeId={`${reactId}-modal`}
                scale={scale}
                pan={pan}
                fullscreen={true}
                activeNodeId={activeNodeId}
                selectedNodeId={selectedNodeId}
                connectedNodeIds={connectedNodeIds}
                connectedEdgeIds={connectedEdgeIds}
                onSelectNode={setSelectedNodeId}
                onHoverNode={handleHoverNode}
                onPanChange={setPan}
                onWheelZoom={handleWheelZoom}
              />

              {renderInspector(true)}
            </div>
          </div>,
          document.body
        )}
    </figure>
  );
}
