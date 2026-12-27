export type NodeKind = 'window' | 'process' | 'cylinder' | 'cloud' | 'stack';
export type NodeEmphasis = 'default' | 'primary' | 'secondary';

export interface DiagramNodeConfig {
  id: string;
  kind: NodeKind;
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  subtitle: string;
  items?: string[];
  step?: string;
  emphasis?: NodeEmphasis;
  detail: {
    role: string;
    summary: string;
    tech: string[];
  };
}

export interface DiagramEdgeConfig {
  id: string;
  from: string;
  to: string;
  d: string;
  label?: string;
  labelX?: number;
  labelY?: number;
  color?: 'accent' | 'secondary' | 'muted';
  bidirectional?: boolean;
  dashed?: boolean;
}

export interface DiagramBoundaryConfig {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  accent?: boolean;
}

export interface DiagramViewConfig {
  id: string;
  label: string;
  description: string;
  viewBox: string;
  boundaries?: DiagramBoundaryConfig[];
  nodes: DiagramNodeConfig[];
  edges: DiagramEdgeConfig[];
}

interface NodeSvgProps {
  node: DiagramNodeConfig;
  selected: boolean;
  highlighted: boolean;
  dimmed: boolean;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}

export function DiagramDefs({ scopeId }: { scopeId: string }) {
  return (
    <defs>
      <pattern
        id={`dots-${scopeId}`}
        width="22"
        height="22"
        patternUnits="userSpaceOnUse"
      >
        <circle cx="1.2" cy="1.2" r="1" fill="var(--grid-dot)" />
      </pattern>

      {(['accent', 'secondary', 'muted'] as const).map((color) => {
        const fill =
          color === 'accent'
            ? 'var(--accent-primary)'
            : color === 'secondary'
              ? 'var(--accent-secondary)'
              : 'var(--text-muted)';
        return (
          <marker
            key={color}
            id={`arr-${color}-${scopeId}`}
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="6.5"
            markerHeight="6.5"
            orient="auto-start-reverse"
          >
            <path d="M 1.2 1.8 L 8.5 5 L 1.2 8.2 z" fill={fill} />
          </marker>
        );
      })}
    </defs>
  );
}

export function BoundaryFrame({ boundary }: { boundary: DiagramBoundaryConfig }) {
  const { x, y, w, h, label, accent = false } = boundary;
  const chipWidth = Math.max(120, label.length * 6.3 + 22);

  return (
    <g aria-hidden="true">
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={14}
        fill={accent ? 'var(--accent-glow)' : 'var(--accent-mint-glow)'}
        fillOpacity={accent ? 0.45 : 0.32}
        stroke={accent ? 'var(--accent-primary)' : 'var(--accent-secondary)'}
        strokeOpacity={0.55}
        strokeWidth={1.15}
        strokeDasharray="5 4"
      />
      <rect
        x={x + 14}
        y={y - 9}
        width={chipWidth}
        height={18}
        rx={6}
        fill="var(--bg-surface)"
        stroke={accent ? 'var(--border-accent)' : 'var(--border-strong)'}
        strokeWidth={1}
      />
      <text
        x={x + 24}
        y={y + 3.2}
        fontSize="9"
        fontWeight="700"
        letterSpacing="0.08em"
        fill={accent ? 'var(--accent-primary)' : 'var(--accent-secondary)'}
        style={{ fontFamily: 'var(--font-mono)' }}
      >
        {label}
      </text>
    </g>
  );
}

interface FlowEdgeProps {
  edge: DiagramEdgeConfig;
  scopeId: string;
  highlighted: boolean;
  dimmed: boolean;
}

export function FlowEdge({ edge, scopeId, highlighted, dimmed }: FlowEdgeProps) {
  const color = edge.color ?? 'muted';
  const stroke =
    color === 'accent'
      ? 'var(--accent-primary)'
      : color === 'secondary'
        ? 'var(--accent-secondary)'
        : 'var(--text-muted)';
  const marker = `url(#arr-${color}-${scopeId})`;
  const labelWidth = edge.label ? Math.max(28, edge.label.length * 5.8 + 14) : 0;

  return (
    <g
      style={{
        opacity: dimmed ? 0.18 : 1,
        transition: 'opacity 180ms ease',
      }}
    >
      <path
        d={edge.d}
        fill="none"
        stroke={stroke}
        strokeWidth={highlighted ? 2.2 : color === 'muted' ? 1.4 : 1.65}
        strokeLinecap="round"
        strokeDasharray={edge.dashed ? '5 4' : undefined}
        markerEnd={marker}
        markerStart={edge.bidirectional ? marker : undefined}
      />
      {edge.label && edge.labelX !== undefined && edge.labelY !== undefined && (
        <g>
          <rect
            x={edge.labelX - labelWidth / 2}
            y={edge.labelY - 10}
            width={labelWidth}
            height={16}
            rx={5}
            fill="var(--bg-surface)"
            stroke={highlighted ? stroke : 'var(--border-subtle)'}
            strokeWidth={highlighted ? 1 : 0.8}
          />
          <text
            x={edge.labelX}
            y={edge.labelY + 1}
            textAnchor="middle"
            fontSize="9.2"
            fontWeight="600"
            fill={color === 'muted' ? 'var(--text-secondary)' : stroke}
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {edge.label}
          </text>
        </g>
      )}
    </g>
  );
}

export function SemanticNode({
  node,
  selected,
  highlighted,
  dimmed,
  onSelect,
  onHover,
}: NodeSvgProps) {
  const { id, kind, x, y, w, h, title, subtitle, step, items, emphasis = 'default' } = node;

  const isPrimary = emphasis === 'primary';
  const isSecondary = emphasis === 'secondary' || kind === 'cylinder';

  const stroke = selected
    ? 'var(--accent-primary)'
    : isPrimary
      ? 'var(--accent-primary)'
      : isSecondary
        ? 'var(--accent-secondary)'
        : 'var(--border-strong)';

  const strokeWidth = selected ? 2.2 : highlighted ? 1.85 : isPrimary ? 1.55 : 1.2;

  const interactiveProps = {
    role: 'button' as const,
    tabIndex: 0,
    'data-node-id': id,
    'aria-label': `${title}: ${subtitle}. Click for implementation details.`,
    'aria-pressed': selected,
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      onSelect(id);
    },
    onMouseEnter: () => onHover(id),
    onMouseLeave: () => onHover(null),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        onSelect(id);
      }
    },
    style: {
      cursor: 'pointer',
      opacity: dimmed ? 0.28 : 1,
      transition: 'opacity 180ms ease',
      outline: 'none',
    },
  };

  if (kind === 'cylinder') {
    const ry = 10;
    const rx = w / 2;
    const cx = x + rx;
    const topCy = y + ry;
    const bottomCy = y + h - ry;

    return (
      <g {...interactiveProps}>
        {selected && (
          <rect
            x={x - 4}
            y={y - 4}
            width={w + 8}
            height={h + 8}
            rx={14}
            fill="none"
            stroke="var(--accent-primary)"
            strokeOpacity={0.35}
            strokeWidth={2}
          />
        )}
        {/* Cylinder body */}
        <path
          d={`M ${x} ${topCy} L ${x} ${bottomCy} A ${rx} ${ry} 0 0 0 ${x + w} ${bottomCy} L ${x + w} ${topCy} Z`}
          fill="var(--bg-surface-elevated)"
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
        {/* Cylinder top cap */}
        <ellipse
          cx={cx}
          cy={topCy}
          rx={rx}
          ry={ry}
          fill="var(--bg-surface)"
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
        {/* Subtle inner sheen on top cap */}
        <ellipse
          cx={cx}
          cy={topCy}
          rx={rx - 3}
          ry={ry - 3}
          fill="var(--accent-mint-glow)"
          fillOpacity={0.55}
        />
        <text
          x={cx}
          y={y + h * 0.54}
          textAnchor="middle"
          fontSize="13.5"
          fontWeight="700"
          fill="var(--text-primary)"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {title}
        </text>
        <text
          x={cx}
          y={y + h * 0.54 + 17}
          textAnchor="middle"
          fontSize="10.8"
          fill="var(--text-secondary)"
          style={{ fontFamily: 'var(--font-sans)' }}
        >
          {subtitle}
        </text>
      </g>
    );
  }

  if (kind === 'window') {
    return (
      <g {...interactiveProps}>
        {selected && (
          <rect
            x={x - 4}
            y={y - 4}
            width={w + 8}
            height={h + 8}
            rx={14}
            fill="none"
            stroke="var(--accent-primary)"
            strokeOpacity={0.35}
            strokeWidth={2}
          />
        )}
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          rx={10}
          fill="var(--bg-surface-elevated)"
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
        {/* Minimal browser window bar */}
        <path
          d={`M ${x} ${y + 18} L ${x + w} ${y + 18}`}
          stroke="var(--border-subtle)"
          strokeWidth={1}
        />
        <circle
          cx={x + 12}
          cy={y + 9}
          r={2.3}
          fill={selected || highlighted ? 'var(--accent-primary)' : 'var(--text-muted)'}
        />
        <circle cx={x + 20} cy={y + 9} r={2.3} fill="var(--border-strong)" />
        <circle cx={x + 28} cy={y + 9} r={2.3} fill="var(--border-strong)" />

        <text
          x={x + w / 2}
          y={y + 44}
          textAnchor="middle"
          fontSize="13.5"
          fontWeight="700"
          fill="var(--text-primary)"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {title}
        </text>
        <text
          x={x + w / 2}
          y={y + 62}
          textAnchor="middle"
          fontSize="10.8"
          fill="var(--text-secondary)"
          style={{ fontFamily: 'var(--font-sans)' }}
        >
          {subtitle}
        </text>
      </g>
    );
  }

  if (kind === 'cloud') {
    return (
      <g {...interactiveProps}>
        {selected && (
          <rect
            x={x - 4}
            y={y - 4}
            width={w + 8}
            height={h + 8}
            rx={18}
            fill="none"
            stroke="var(--accent-primary)"
            strokeOpacity={0.35}
            strokeWidth={2}
          />
        )}
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          rx={16}
          fill="var(--bg-surface-elevated)"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeDasharray={isPrimary ? undefined : '4 3'}
        />
        {/* Crisp mini cloud icon */}
        <path
          d={`M ${x + 14} ${y + 24} h 10 a 3.5 3.5 0 0 0 .5 -7 a 5 5 0 0 0 -9.5 -1.5 a 3.5 3.5 0 0 0 -1 8.5 z`}
          fill="none"
          stroke={isPrimary ? 'var(--accent-primary)' : 'var(--accent-secondary)'}
          strokeWidth={1.35}
          strokeLinejoin="round"
        />
        <text
          x={x + 32}
          y={y + h / 2 - 4}
          fontSize="13"
          fontWeight="700"
          fill="var(--text-primary)"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {title}
        </text>
        <text
          x={x + 32}
          y={y + h / 2 + 14}
          fontSize="10.6"
          fill="var(--text-secondary)"
          style={{ fontFamily: 'var(--font-sans)' }}
        >
          {subtitle}
        </text>
      </g>
    );
  }

  if (kind === 'stack' && items && items.length > 0) {
    const gap = 7;
    const itemH = (h - gap * (items.length - 1)) / items.length;
    return (
      <g {...interactiveProps}>
        {selected && (
          <rect
            x={x - 4}
            y={y - 4}
            width={w + 8}
            height={h + 8}
            rx={12}
            fill="none"
            stroke="var(--accent-primary)"
            strokeOpacity={0.35}
            strokeWidth={2}
          />
        )}
        {items.map((item, idx) => {
          const iy = y + idx * (itemH + gap);
          return (
            <g key={item}>
              <rect
                x={x}
                y={iy}
                width={w}
                height={itemH}
                rx={8}
                fill="var(--bg-surface-elevated)"
                stroke={stroke}
                strokeWidth={strokeWidth}
              />
              <circle
                cx={x + 14}
                cy={iy + itemH / 2}
                r={3}
                fill="var(--accent-secondary)"
              />
              <text
                x={x + 25}
                y={iy + itemH / 2 + 4}
                fontSize="11.2"
                fontWeight="600"
                fill="var(--text-primary)"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {item}
              </text>
            </g>
          );
        })}
      </g>
    );
  }

  // Default: 'process'
  return (
    <g {...interactiveProps}>
      {selected && (
        <rect
          x={x - 4}
          y={y - 4}
          width={w + 8}
          height={h + 8}
          rx={14}
          fill="none"
          stroke="var(--accent-primary)"
          strokeOpacity={0.35}
          strokeWidth={2}
        />
      )}
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={11}
        fill="var(--bg-surface-elevated)"
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
      {isPrimary && (
        <rect
          x={x + 1}
          y={y + 10}
          width={3}
          height={h - 20}
          rx={1.5}
          fill="var(--accent-primary)"
        />
      )}
      {step && (
        <g>
          <rect
            x={x + w - 30}
            y={y + 8}
            width={22}
            height={16}
            rx={5}
            fill={isPrimary ? 'var(--accent-primary)' : 'var(--bg-surface)'}
            stroke={isPrimary ? 'none' : 'var(--border-subtle)'}
            strokeWidth={0.8}
          />
          <text
            x={x + w - 19}
            y={y + 19}
            textAnchor="middle"
            fontSize="9"
            fontWeight="700"
            fill={isPrimary ? 'var(--accent-primary-fg)' : 'var(--text-muted)'}
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {step}
          </text>
        </g>
      )}
      <text
        x={x + 14}
        y={y + h / 2 - 4}
        fontSize="13.5"
        fontWeight="700"
        fill="var(--text-primary)"
        style={{ fontFamily: 'var(--font-display)' }}
      >
        {title}
      </text>
      <text
        x={x + 14}
        y={y + h / 2 + 14}
        fontSize="10.8"
        fill="var(--text-secondary)"
        style={{ fontFamily: 'var(--font-sans)' }}
      >
        {subtitle}
      </text>
    </g>
  );
}
