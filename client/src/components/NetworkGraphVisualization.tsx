import { useEffect, useRef, useMemo, useState, useCallback } from 'react';
import * as d3 from 'd3';
import { buildNetworkLayout, NETWORK_LAYOUT } from '../lib/network-dag.js';
import type { NetworkNode } from '../lib/network-dag.js';
import type { CommitNode } from '../lib/api.js';
import {
  GRAPH_BG,
  TEXT_PRIMARY,
  TEXT_SECONDARY,
  TEXT_MUTED,
  FONT_UI,
  FONT_MONO,
  laneColor,
  EDGE_WIDTH,
  EDGE_HALO_WIDTH,
  measureText,
} from '../lib/graph-theme.js';

const { LANE_HEIGHT, LANE_PADDING_TOP } = NETWORK_LAYOUT;
const NODE_RADIUS = 5;
const DEFAULT_LABEL_WIDTH = 220;
const MIN_LABEL_WIDTH = 160;
const MAX_LABEL_WIDTH = 520;
const AXIS_HEIGHT = 30;
const MIN_X_SCALE = 0.35;
const MAX_X_SCALE = 3;
const ARROW_LEN = 7;

function formatFullDate(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

interface Props {
  commits: CommitNode[];
  selectedOid: string | null;
  onSelectCommit: (oid: string) => void;
  branchMap: Map<string, string[]>;
  defaultBranch?: string;
  selectedBranches: string[];
}

/**
 * Network graph: one horizontal lane per branch, time flows left to right,
 * branch names in a fixed left column. Lanes are drawn at 1:1 vertically (text
 * never shrinks); the timeline can be stretched or compressed horizontally
 * (Ctrl/Cmd + wheel, the +/- buttons, or keyboard) and scrolled natively.
 */
export default function NetworkGraphVisualization({
  commits,
  selectedOid,
  onSelectCommit,
  branchMap,
  defaultBranch,
  selectedBranches,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const labelColRef = useRef<HTMLDivElement>(null);
  const [xScale, setXScale] = useState(1);
  const [labelWidthOverride, setLabelWidthOverride] = useState<number | null>(null);
  const [view, setView] = useState({ left: 0, top: 0, width: 1000, height: 600 });
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [hoverLane, setHoverLane] = useState<number | null>(null);
  const [soloLane, setSoloLane] = useState<number | null>(null);
  const didInitialScroll = useRef<string>('');

  const layout = useMemo(
    () => buildNetworkLayout(commits, branchMap, defaultBranch, selectedBranches),
    [commits, branchMap, defaultBranch, selectedBranches]
  );

  // Size the label column to fit the longest branch name (+ dot, badge, padding), within bounds.
  const autoLabelWidth = useMemo(() => {
    let w = 0;
    for (const name of layout.branches) {
      const badge = layout.virtualBranches.has(name) || name === defaultBranch ? 62 : 0;
      w = Math.max(w, measureText(name, `13px ${FONT_MONO}`) + badge);
    }
    return Math.round(Math.max(DEFAULT_LABEL_WIDTH, Math.min(380, w + 52)));
  }, [layout, defaultBranch]);
  const labelWidth = labelWidthOverride ?? autoLabelWidth;

  // Horizontal positions are scaled; vertical positions are 1:1.
  const sx = useCallback((x: number) => x * xScale, [xScale]);
  const contentWidth = Math.max(layout.totalWidth * xScale + 80, view.width);
  const contentHeight = layout.totalHeight + AXIS_HEIGHT;
  const focusLane = soloLane ?? hoverLane;

  const nodeByKey = useMemo(() => {
    const m = new Map<string, NetworkNode>();
    for (const n of layout.nodes) m.set(n.nodeKey, n);
    return m;
  }, [layout]);

  // Lane extents: draw each lane's guide line only where the branch has commits.
  const laneExtents = useMemo(() => {
    const ext = new Map<number, { min: number; max: number }>();
    for (const n of layout.nodes) {
      const e = ext.get(n.lane) ?? { min: Infinity, max: -Infinity };
      e.min = Math.min(e.min, n.x);
      e.max = Math.max(e.max, n.x);
      ext.set(n.lane, e);
    }
    for (const e of layout.edges) {
      if (!e.lanes) continue;
      for (const lane of e.lanes) {
        const cur = ext.get(lane);
        if (!cur) continue;
        cur.min = Math.min(cur.min, Math.min(e.x1, e.x2));
        cur.max = Math.max(cur.max, Math.max(e.x1, e.x2));
      }
    }
    return ext;
  }, [layout]);

  // Real date ticks: one label per day/week/month boundary depending on density,
  // placed at the first commit on or after that boundary (x is commit order).
  const dateTicks = useMemo(() => {
    const pts = layout.nodes
      .map((n) => ({ x: n.x, t: new Date(n.committedDate).getTime() }))
      .filter((p) => p.t > 0)
      .sort((a, b) => a.x - b.x || a.t - b.t);
    if (pts.length === 0) return [] as Array<{ x: number; label: string; major: boolean }>;
    const spanDays = (pts[pts.length - 1]!.t - pts[0]!.t) / 86400000;
    const unit: 'day' | 'month' = spanDays > 120 ? 'month' : 'day';
    const keyOf = (t: number) => {
      const d = new Date(t);
      return unit === 'month' ? `${d.getFullYear()}-${d.getMonth()}` : `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    };
    const fmtDay = d3.timeFormat('%b %-d');
    const fmtMonth = d3.timeFormat('%b %Y');
    const ticks: Array<{ x: number; label: string; major: boolean }> = [];
    let lastKey = '';
    let lastYear = -1;
    let lastMonth = -1;
    for (const p of pts) {
      const k = keyOf(p.t);
      if (k === lastKey) continue;
      lastKey = k;
      const d = new Date(p.t);
      const major = unit === 'month' ? d.getFullYear() !== lastYear : d.getMonth() !== lastMonth;
      lastYear = d.getFullYear();
      lastMonth = d.getMonth();
      ticks.push({ x: p.x, label: unit === 'month' ? fmtMonth(d) : fmtDay(d), major });
    }
    return ticks;
  }, [layout]);

  // Drop tick labels that would overlap at the current horizontal scale.
  const visibleTicks = useMemo(() => {
    const out: typeof dateTicks = [];
    let lastX = -Infinity;
    for (const t of dateTicks) {
      const x = sx(t.x);
      if (x - lastX >= 64) {
        out.push(t);
        lastX = x;
      }
    }
    return out;
  }, [dateTicks, sx]);

  // Orthogonal edges with rounded corners. Fork: leave the parent lane, turn,
  // run along the child lane. Merge: run along the source lane, then drop into
  // the target with an arrowhead.
  const edgePaths = useMemo(() => {
    const r = 8;
    return layout.edges.map((e) => {
      const x1 = sx(e.x1);
      const x2 = sx(e.x2);
      const { y1, y2 } = e;
      let d: string;
      let arrow: { x: number; y: number; dir: 'up' | 'down' | 'right' } | null = null;
      if (!e.isCrossLane || y1 === y2) {
        d = `M ${x1} ${y1} L ${x2} ${y2}`;
      } else {
        const down = y2 > y1 ? 1 : -1;
        const n1 = nodeByKey.get(e.sourceKey);
        const n2 = nodeByKey.get(e.targetKey);
        // Merge into a lane (target is an existing commit on a lane already drawn): go
        // horizontally first on the source lane, then vertically into the target.
        const mergeStyle = !!n2 && !!n1 && n2.isMerge && n2.lane !== n1.lane;
        if (mergeStyle) {
          const cx = x2;
          const dx = cx - x1;
          const rr = Math.min(r, Math.abs(dx) / 2, Math.abs(y2 - y1) / 2);
          const h = dx >= 0 ? 1 : -1;
          d = `M ${x1} ${y1} L ${cx - h * rr} ${y1} Q ${cx} ${y1} ${cx} ${y1 + down * rr} L ${cx} ${y2 - down * (NODE_RADIUS + ARROW_LEN)}`;
          arrow = { x: cx, y: y2 - down * (NODE_RADIUS + 1), dir: down > 0 ? 'down' : 'up' };
        } else {
          // Fork: drop vertically from the parent, then run along the child's lane.
          const cx = x1;
          const dx = x2 - cx;
          const rr = Math.min(r, Math.abs(dx) / 2 || r, Math.abs(y2 - y1) / 2);
          const h = dx >= 0 ? 1 : -1;
          d = `M ${x1} ${y1} L ${cx} ${y2 - down * rr} Q ${cx} ${y2} ${cx + h * rr} ${y2} L ${x2 - (dx === 0 ? 0 : h * (NODE_RADIUS + ARROW_LEN))} ${y2}`;
          if (Math.abs(dx) > NODE_RADIUS + ARROW_LEN + rr) arrow = { x: x2 - h * (NODE_RADIUS + 1), y: y2, dir: 'right' };
        }
      }
      return { d, arrow, color: e.color, lanes: e.lanes ?? null, cross: e.isCrossLane };
    });
  }, [layout, sx, nodeByKey]);

  // Track scroll/size for sticky axis + virtualization of offscreen nodes.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => {
      setView({ left: el.scrollLeft, top: el.scrollTop, width: el.clientWidth, height: el.clientHeight });
      if (labelColRef.current) labelColRef.current.style.transform = `translateY(${-el.scrollTop}px)`;
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    el.addEventListener('scroll', update, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener('scroll', update);
    };
  }, []);

  // On first render of a dataset: if the whole timeline fits with commits still at
  // least ~14px apart, show all of it; otherwise start at the newest commits (right
  // edge), like GitHub. Only the horizontal spacing changes; text size never does.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || layout.nodes.length === 0) return;
    const fp = `${layout.nodes.length}:${layout.totalWidth}`;
    if (didInitialScroll.current === fp) return;
    didInitialScroll.current = fp;
    const fit = (el.clientWidth - 48) / Math.max(1, layout.totalWidth);
    if (fit >= 0.5) {
      setXScale(Math.min(fit, 1.6));
      requestAnimationFrame(() => {
        el.scrollLeft = 0;
      });
    } else {
      setXScale(1);
      requestAnimationFrame(() => {
        el.scrollLeft = el.scrollWidth;
      });
    }
  }, [layout]);

  // Ctrl/Cmd + wheel stretches the timeline around the cursor; plain wheel scrolls.
  const zoomAt = useCallback(
    (factor: number, anchorClientX?: number) => {
      const el = scrollRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const anchorX = anchorClientX !== undefined ? anchorClientX - rect.left : el.clientWidth / 2;
      const contentX = (el.scrollLeft + anchorX) / xScale;
      const next = Math.max(MIN_X_SCALE, Math.min(MAX_X_SCALE, xScale * factor));
      if (next === xScale) return;
      setXScale(next);
      requestAnimationFrame(() => {
        el.scrollLeft = contentX * next - anchorX;
      });
    },
    [xScale]
  );

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX);
      } else if (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollHeight <= el.clientHeight + 1) {
        // Few lanes (no vertical scroll needed): map the vertical wheel to horizontal scrolling.
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  // Keyboard: ←/→ previous/next commit on the selected commit's lane,
  // ↑/↓ jump to the nearest commit on the lane above/below, +/- zoom, End = latest.
  const lanesNodes = useMemo(() => {
    const m = new Map<number, NetworkNode[]>();
    for (const n of layout.nodes) {
      const list = m.get(n.lane) ?? [];
      list.push(n);
      m.set(n.lane, list);
    }
    for (const list of m.values()) list.sort((a, b) => a.x - b.x);
    return m;
  }, [layout]);

  const selectedNode = useMemo(() => {
    if (!selectedOid) return null;
    return (
      layout.nodes.find((n) => n.oid === selectedOid && n.isPrimary) ??
      layout.nodes.find((n) => n.oid === selectedOid) ??
      null
    );
  }, [layout, selectedOid]);

  const revealNode = useCallback(
    (n: NetworkNode) => {
      const el = scrollRef.current;
      if (!el) return;
      const x = sx(n.x);
      const y = n.y;
      const margin = 80;
      let left = el.scrollLeft;
      let top = el.scrollTop;
      if (x < left + margin) left = x - el.clientWidth / 3;
      else if (x > left + el.clientWidth - margin) left = x - (el.clientWidth * 2) / 3;
      if (y < top + margin / 2) top = y - el.clientHeight / 3;
      else if (y > top + el.clientHeight - AXIS_HEIGHT - margin / 2) top = y - el.clientHeight / 2;
      el.scrollTo({ left: Math.max(0, left), top: Math.max(0, top), behavior: 'smooth' });
    },
    [sx]
  );

  useEffect(() => {
    if (selectedNode) revealNode(selectedNode);
  }, [selectedNode]); // eslint-disable-line react-hooks/exhaustive-deps

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      zoomAt(1.25);
      return;
    }
    if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      zoomAt(0.8);
      return;
    }
    if (e.key === 'End') {
      e.preventDefault();
      scrollRef.current?.scrollTo({ left: scrollRef.current.scrollWidth, behavior: 'smooth' });
      return;
    }
    if (e.key === 'Home') {
      e.preventDefault();
      scrollRef.current?.scrollTo({ left: 0, behavior: 'smooth' });
      return;
    }
    if (e.key === 'Escape') {
      setSoloLane(null);
      return;
    }
    const cur = selectedNode ?? lanesNodes.get(0)?.[lanesNodes.get(0)!.length - 1] ?? null;
    if (!cur) return;
    let next: NetworkNode | null = null;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const list = lanesNodes.get(cur.lane) ?? [];
      const i = list.findIndex((n) => n.nodeKey === cur.nodeKey);
      next = list[i + (e.key === 'ArrowRight' ? 1 : -1)] ?? null;
      if (!selectedNode) next = cur;
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const lanes = [...lanesNodes.keys()].sort((a, b) => a - b);
      const li = lanes.indexOf(cur.lane) + (e.key === 'ArrowDown' ? 1 : -1);
      const lane = lanes[li];
      if (lane !== undefined) {
        const list = lanesNodes.get(lane) ?? [];
        next = list.reduce<NetworkNode | null>((best, n) => (!best || Math.abs(n.x - cur.x) < Math.abs(best.x - cur.x) ? n : best), null);
      }
    }
    if (next) {
      e.preventDefault();
      onSelectCommit(next.oid);
      revealNode(next);
    }
  };

  // Label column resize (drag the divider).
  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = labelWidth;
    const move = (ev: MouseEvent) =>
      setLabelWidthOverride(Math.max(MIN_LABEL_WIDTH, Math.min(MAX_LABEL_WIDTH, startW + ev.clientX - startX)));
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  if (commits.length === 0) {
    return (
      <div
        style={{
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: TEXT_MUTED,
          fontSize: '0.875rem',
        }}
      >
        No commits to display
      </div>
    );
  }

  const xMin = view.left - 40;
  const xMax = view.left + view.width + 40;
  const visibleNodes = layout.nodes.filter((n) => {
    const x = sx(n.x);
    return x >= xMin && x <= xMax;
  });
  const hoverNode = hoverKey ? nodeByKey.get(hoverKey) ?? null : null;
  const dimLane = (lanes: [number, number] | null | number) => {
    if (focusLane === null) return false;
    if (typeof lanes === 'number') return lanes !== focusLane;
    return !lanes || !lanes.includes(focusLane);
  };

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        position: 'relative',
        display: 'flex',
        background: GRAPH_BG,
        fontFamily: FONT_UI,
      }}
    >
      {/* Branch label column (fixed width, scrolls vertically with the lanes) */}
      <div
        style={{
          width: labelWidth,
          flexShrink: 0,
          position: 'relative',
          overflow: 'hidden',
          borderRight: '1px solid #30363d',
          background: '#010409',
          zIndex: 3,
        }}
      >
        <div ref={labelColRef} style={{ position: 'absolute', top: 0, left: 0, right: 0, willChange: 'transform' }}>
          {layout.branches.map((name, i) => {
            const color = laneColor(i);
            const laneY = LANE_PADDING_TOP + i * LANE_HEIGHT;
            const isVirtual = layout.virtualBranches.has(name);
            const isDefault = name === defaultBranch;
            const isSolo = soloLane === i;
            const dim = dimLane(i);
            return (
              <div
                key={name}
                role="button"
                tabIndex={-1}
                title={`${name}${isVirtual ? ' (merged, branch deleted)' : ''}\nClick to highlight this branch, click again to clear`}
                onMouseEnter={() => setHoverLane(i)}
                onMouseLeave={() => setHoverLane(null)}
                onClick={() => setSoloLane(isSolo ? null : i)}
                style={{
                  position: 'absolute',
                  top: laneY,
                  left: 0,
                  right: 0,
                  height: LANE_HEIGHT,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '0 10px 0 12px',
                  cursor: 'pointer',
                  opacity: dim ? 0.4 : 1,
                  background: isSolo ? 'rgba(56,139,253,0.12)' : hoverLane === i ? 'rgba(177,186,196,0.06)' : 'transparent',
                  borderLeft: `3px solid ${isSolo || hoverLane === i ? color : 'transparent'}`,
                }}
              >
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    flexShrink: 0,
                    background: isVirtual ? 'transparent' : color,
                    border: `2px solid ${color}`,
                  }}
                />
                <span
                  style={{
                    flex: 1,
                    minWidth: 0,
                    color: isVirtual ? TEXT_SECONDARY : TEXT_PRIMARY,
                    fontSize: 13,
                    fontFamily: FONT_MONO,
                    fontWeight: isDefault ? 600 : 400,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    direction: 'rtl',
                    textAlign: 'left',
                  }}
                >
                  {/* RTL + bdi keeps the END of long names visible (feat/…/my-change) */}
                  <bdi>{name}</bdi>
                </span>
                {isDefault && (
                  <span style={{ fontSize: 10, color: '#58a6ff', border: '1px solid #1f6feb', borderRadius: 10, padding: '0 6px', flexShrink: 0 }}>
                    default
                  </span>
                )}
                {isVirtual && (
                  <span style={{ fontSize: 10, color: TEXT_SECONDARY, border: '1px solid #30363d', borderRadius: 10, padding: '0 6px', flexShrink: 0 }}>
                    merged
                  </span>
                )}
              </div>
            );
          })}
        </div>
        {/* Resize handle */}
        <div
          onMouseDown={startResize}
          title="Drag to resize"
          style={{ position: 'absolute', top: 0, right: -3, width: 6, bottom: 0, cursor: 'col-resize', zIndex: 4 }}
        />
      </div>

      {/* Graph area */}
      <div style={{ flex: 1, minWidth: 0, position: 'relative' }}>
        <div
          ref={scrollRef}
          tabIndex={0}
          aria-label="Branch network graph. Arrow keys move between commits, plus and minus zoom the timeline."
          onKeyDown={onKeyDown}
          style={{ position: 'absolute', inset: 0, overflow: 'auto', outline: 'none' }}
        >
          <svg width={contentWidth} height={contentHeight} style={{ display: 'block' }}>
            {/* Lane bands + guide lines (only where the branch is alive) */}
            {layout.branches.map((name, i) => {
              const laneY = LANE_PADDING_TOP + i * LANE_HEIGHT;
              const ext = laneExtents.get(i);
              const isVirtual = layout.virtualBranches.has(name);
              const dim = dimLane(i);
              return (
                <g key={`lane-${name}`} opacity={dim ? 0.35 : 1}>
                  {(i % 2 === 1 || soloLane === i) && (
                    <rect
                      x={0}
                      y={laneY}
                      width={contentWidth}
                      height={LANE_HEIGHT}
                      fill={soloLane === i ? 'rgba(56,139,253,0.08)' : 'rgba(255,255,255,0.025)'}
                    />
                  )}
                  {ext && (
                    <line
                      x1={sx(ext.min)}
                      x2={sx(ext.max)}
                      y1={laneY + LANE_HEIGHT / 2}
                      y2={laneY + LANE_HEIGHT / 2}
                      stroke={laneColor(i)}
                      strokeOpacity={0.35}
                      strokeWidth={1.5}
                      strokeDasharray={isVirtual ? '4 4' : undefined}
                    />
                  )}
                </g>
              );
            })}

            {/* Faint vertical guides at date boundaries */}
            {visibleTicks.map((t) => (
              <line
                key={`g-${t.x}`}
                x1={sx(t.x)}
                x2={sx(t.x)}
                y1={LANE_PADDING_TOP - 6}
                y2={layout.totalHeight}
                stroke="#30363d"
                strokeOpacity={t.major ? 0.7 : 0.35}
                strokeDasharray={t.major ? undefined : '2 4'}
              />
            ))}

            {/* Edges: halo, then colored path with arrowheads on cross-lane edges */}
            <g fill="none" strokeLinecap="round" strokeLinejoin="round">
              {edgePaths.map((e, i) => (
                <path key={`h-${i}`} d={e.d} stroke={GRAPH_BG} strokeWidth={EDGE_HALO_WIDTH} />
              ))}
              {edgePaths.map((e, i) => {
                const dim = dimLane(e.lanes);
                return (
                  <g key={`e-${i}`} opacity={dim ? 0.15 : 1}>
                    <path d={e.d} stroke={e.color} strokeWidth={e.cross ? EDGE_WIDTH + 0.5 : EDGE_WIDTH} strokeOpacity={e.cross ? 0.95 : 0.8} />
                    {e.arrow && (
                      <path
                        d={
                          e.arrow.dir === 'right'
                            ? `M ${e.arrow.x - ARROW_LEN} ${e.arrow.y - 4.5} L ${e.arrow.x} ${e.arrow.y} L ${e.arrow.x - ARROW_LEN} ${e.arrow.y + 4.5} Z`
                            : e.arrow.dir === 'down'
                              ? `M ${e.arrow.x - 4.5} ${e.arrow.y - ARROW_LEN} L ${e.arrow.x} ${e.arrow.y} L ${e.arrow.x + 4.5} ${e.arrow.y - ARROW_LEN} Z`
                              : `M ${e.arrow.x - 4.5} ${e.arrow.y + ARROW_LEN} L ${e.arrow.x} ${e.arrow.y} L ${e.arrow.x + 4.5} ${e.arrow.y + ARROW_LEN} Z`
                        }
                        fill={e.color}
                        stroke="none"
                      />
                    )}
                  </g>
                );
              })}
            </g>

            {/* Nodes (only those in the horizontal viewport) */}
            {visibleNodes.map((n) => {
              const color = laneColor(n.lane);
              const isSel = n.oid === selectedOid;
              const isHover = n.nodeKey === hoverKey;
              const dim = dimLane(n.lane);
              const x = sx(n.x);
              const r = n.isPrimary ? NODE_RADIUS : NODE_RADIUS - 1;
              return (
                <g
                  key={n.nodeKey}
                  style={{ cursor: 'pointer' }}
                  opacity={dim ? 0.3 : 1}
                  onMouseEnter={() => setHoverKey(n.nodeKey)}
                  onMouseLeave={() => setHoverKey((k) => (k === n.nodeKey ? null : k))}
                  onClick={() => {
                    onSelectCommit(n.oid);
                    scrollRef.current?.focus({ preventScroll: true });
                  }}
                >
                  <circle cx={x} cy={n.y} r={12} fill="transparent" />
                  {(isSel || isHover) && (
                    <circle cx={x} cy={n.y} r={r + 4} fill="none" stroke={color} strokeWidth={2} strokeOpacity={isSel ? 0.8 : 0.4} />
                  )}
                  <circle
                    cx={x}
                    cy={n.y}
                    r={r}
                    fill={n.isMerge ? GRAPH_BG : isSel ? '#ffffff' : color}
                    stroke={color}
                    strokeWidth={2}
                  />
                </g>
              );
            })}
          </svg>
        </div>

        {/* Sticky date axis (follows horizontal scroll, always visible at the bottom) */}
        {(() => {
          const first = [...layout.nodes].sort((a, b) => a.x - b.x).find((n) => sx(n.x) >= view.left + 4);
          const last = [...layout.nodes].sort((a, b) => b.x - a.x).find((n) => sx(n.x) <= view.left + view.width - 4);
          if (!first) return null;
          const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
          return (
            <div
              style={{
                position: 'absolute',
                left: 8,
                bottom: AXIS_HEIGHT + 6,
                zIndex: 3,
                pointerEvents: 'none',
                fontSize: 11,
                color: TEXT_SECONDARY,
                background: 'rgba(1,4,9,0.85)',
                border: '1px solid #30363d',
                borderRadius: 10,
                padding: '1px 8px',
              }}
            >
              Showing {fmt(first.committedDate)}
              {last && last.committedDate.slice(0, 10) !== first.committedDate.slice(0, 10) ? ` → ${fmt(last.committedDate)}` : ''}
            </div>
          );
        })()}
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: AXIS_HEIGHT,
            background: 'rgba(1,4,9,0.92)',
            borderTop: '1px solid #30363d',
            overflow: 'hidden',
            pointerEvents: 'none',
            zIndex: 2,
          }}
        >
          {visibleTicks
            .filter((t) => sx(t.x) >= view.left - 80 && sx(t.x) <= view.left + view.width + 80)
            .map((t) => (
              <span
                key={`t-${t.x}`}
                style={{
                  position: 'absolute',
                  left: Math.max(4, sx(t.x) - view.left),
                  top: 7,
                  transform: sx(t.x) - view.left < 40 ? 'none' : 'translateX(-50%)',
                  fontSize: 12,
                  fontWeight: t.major ? 600 : 400,
                  color: t.major ? TEXT_PRIMARY : TEXT_SECONDARY,
                  whiteSpace: 'nowrap',
                }}
              >
                {t.label}
              </span>
            ))}
        </div>

        {/* Timeline zoom controls */}
        <div
          style={{
            position: 'absolute',
            top: 8,
            right: 12,
            display: 'flex',
            gap: 4,
            zIndex: 4,
            background: '#161b22',
            border: '1px solid #30363d',
            borderRadius: 8,
            padding: 3,
            boxShadow: '0 4px 12px rgba(1,4,9,0.5)',
          }}
        >
          {[
            { label: '−', title: 'Compress timeline (−)', on: () => zoomAt(0.8) },
            { label: `${Math.round(xScale * 100)}%`, title: 'Reset timeline zoom', on: () => setXScale(1) },
            { label: '+', title: 'Stretch timeline (+ or Ctrl/⌘ + scroll)', on: () => zoomAt(1.25) },
            {
              label: 'Latest →',
              title: 'Jump to the newest commits (End)',
              on: () => scrollRef.current?.scrollTo({ left: scrollRef.current.scrollWidth, behavior: 'smooth' }),
            },
          ].map((b) => (
            <button
              key={b.title}
              onClick={b.on}
              title={b.title}
              style={{
                minWidth: 30,
                height: 26,
                padding: '0 8px',
                background: 'transparent',
                border: 'none',
                borderRadius: 6,
                color: TEXT_PRIMARY,
                fontSize: 12,
                cursor: 'pointer',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = '#30363d')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
            >
              {b.label}
            </button>
          ))}
        </div>

        {/* Solo banner */}
        {soloLane !== null && layout.branches[soloLane] && (
          <div
            style={{
              position: 'absolute',
              top: 8,
              left: 12,
              zIndex: 4,
              background: '#161b22',
              border: `1px solid ${laneColor(soloLane)}`,
              borderRadius: 16,
              padding: '4px 10px',
              fontSize: 12,
              color: TEXT_PRIMARY,
              display: 'flex',
              gap: 8,
              alignItems: 'center',
            }}
          >
            Highlighting <span style={{ fontFamily: FONT_MONO }}>{layout.branches[soloLane]}</span>
            <button
              onClick={() => setSoloLane(null)}
              style={{ background: 'transparent', border: 'none', color: TEXT_SECONDARY, cursor: 'pointer', fontSize: 12 }}
              title="Clear (Esc)"
            >
              ✕
            </button>
          </div>
        )}

        {/* Hover card */}
        {hoverNode && (
          <div
            style={{
              position: 'absolute',
              left: Math.max(8, Math.min(sx(hoverNode.x) - view.left + 14, view.width - 380)),
              top: Math.max(8, Math.min(hoverNode.y - view.top + 14, view.height - AXIS_HEIGHT - 120)),
              maxWidth: 360,
              pointerEvents: 'none',
              background: '#161b22',
              border: '1px solid #30363d',
              borderRadius: 8,
              padding: '8px 12px',
              boxShadow: '0 8px 24px rgba(1,4,9,0.6)',
              zIndex: 5,
              fontSize: 12,
              color: TEXT_SECONDARY,
            }}
          >
            <div style={{ color: TEXT_PRIMARY, fontWeight: 600, marginBottom: 4, wordBreak: 'break-word' }}>
              {hoverNode.message.split('\n')[0]}
            </div>
            <div>
              {hoverNode.author?.name ?? 'Unknown'}
              {hoverNode.author?.user?.login ? ` (@${hoverNode.author.user.login})` : ''} · {formatFullDate(hoverNode.committedDate)}
            </div>
            <div style={{ marginTop: 2 }}>
              <span style={{ fontFamily: FONT_MONO }}>{hoverNode.abbreviatedOid}</span>
              <span style={{ color: '#3fb950', marginLeft: 8 }}>+{hoverNode.additions}</span>
              <span style={{ color: '#f85149', marginLeft: 6 }}>−{hoverNode.deletions}</span>
              {hoverNode.isMerge && <span style={{ color: '#a98bf5', marginLeft: 8 }}>merge</span>}
            </div>
            <div style={{ marginTop: 4, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              <span
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 11,
                  color: TEXT_PRIMARY,
                  border: `1px solid ${laneColor(hoverNode.lane)}`,
                  borderRadius: 10,
                  padding: '0 6px',
                }}
              >
                {hoverNode.branch}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
