import { useEffect, useRef, useMemo, useState, useCallback } from 'react';
import { buildDag, calcGraphWidth, GRAPH_CONSTANTS } from '../lib/dag.js';
import type { DagNode } from '../lib/dag.js';
import type { CommitNode } from '../lib/api.js';
import {
  GRAPH_BG,
  TEXT_PRIMARY,
  TEXT_SECONDARY,
  TEXT_MUTED,
  ROW_HOVER_BG,
  ROW_SELECTED_BG,
  FONT_UI,
  FONT_MONO,
  laneColor,
  EDGE_WIDTH,
  EDGE_HALO_WIDTH,
  fitText,
} from '../lib/graph-theme.js';

const { NODE_RADIUS, ROW_HEIGHT } = GRAPH_CONSTANTS;

// Layout (unchanged orientation): commit details on the LEFT, graph lanes on the RIGHT.
const PAD_LEFT = 16;
const SHA_COL = 72;
const DATE_COL = 84;
const AUTHOR_COL = 132;
const MIN_MSG_COL = 240;
const MAX_MSG_COL = 640;
const GAP = 12;
const BRANCH_PILL_MAX = 180;
const OVERSCAN_ROWS = 12;

const MSG_FONT = `13px ${FONT_UI}`;
const PILL_FONT = `600 11px ${FONT_UI}`;

function formatDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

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
  branchMap?: Map<string, string[]>;
  defaultBranch?: string;
}

interface EdgePath {
  d: string;
  color: string;
  fromRow: number;
  toRow: number;
  lanes: number[];
}

/**
 * Commit graph: one row per commit (newest on top), commit details on the left
 * and the lane graph on the right. Rendered 1:1 (no zoom-to-fit) inside a native
 * scroll container, so text is always full size; only rows near the viewport are
 * drawn, so large histories stay fast.
 */
export default function GraphVisualization({
  commits,
  selectedOid,
  onSelectCommit,
  branchMap,
  defaultBranch,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ top: 0, left: 0, height: 800, width: 1200 });
  const [hoverRow, setHoverRow] = useState<number | null>(null);
  const [hoverLane, setHoverLane] = useState<number | null>(null);

  const nodes = useMemo(
    () => buildDag(commits, branchMap, defaultBranch),
    [commits, branchMap, defaultBranch]
  );
  const rowByOid = useMemo(() => {
    const m = new Map<string, number>();
    nodes.forEach((n, i) => m.set(n.oid, i));
    return m;
  }, [nodes]);

  // Branch tips: the newest loaded commit of each branch gets a label pill.
  const tipLabels = useMemo(() => {
    const labels = new Map<string, string[]>();
    if (!branchMap) return labels;
    const seen = new Set<string>();
    for (const n of nodes) {
      for (const b of branchMap.get(n.oid) ?? []) {
        if (seen.has(b)) continue;
        seen.add(b);
        const list = labels.get(n.oid) ?? [];
        list.push(b);
        labels.set(n.oid, list);
      }
    }
    for (const list of labels.values()) {
      list.sort((a, b) => (a === defaultBranch ? -1 : b === defaultBranch ? 1 : a.localeCompare(b)));
    }
    return labels;
  }, [nodes, branchMap, defaultBranch]);

  // Column geometry depends on the viewport width: the message column flexes.
  const graphWidth = Math.max(calcGraphWidth(nodes), 48);
  const fixedCols = PAD_LEFT + SHA_COL + GAP + DATE_COL + GAP + AUTHOR_COL + GAP + GAP + graphWidth + 16;
  const msgCol = Math.max(MIN_MSG_COL, Math.min(MAX_MSG_COL, viewport.width - fixedCols));
  const xSha = PAD_LEFT;
  const xMsg = xSha + SHA_COL + GAP;
  const xAuthor = xMsg + msgCol + GAP;
  const xDate = xAuthor + AUTHOR_COL + GAP;
  const xGraph = xDate + DATE_COL + GAP;
  const contentWidth = xGraph + graphWidth + 16;
  const contentHeight = nodes.length * ROW_HEIGHT + 8;

  // Edges: straight within a lane, rounded elbow when changing lanes.
  const edges = useMemo<EdgePath[]>(() => {
    const out: EdgePath[] = [];
    const byOid = new Map<string, DagNode>();
    for (const n of nodes) byOid.set(n.oid, n);
    const r = Math.min(8, ROW_HEIGHT / 2 - 2);
    for (const child of nodes) {
      child.parents.nodes.forEach((pRef, pIdx) => {
        const parent = byOid.get(pRef.oid);
        if (!parent) return;
        const x1 = xGraph + child.x;
        const y1 = child.y;
        const x2 = xGraph + parent.x;
        const y2 = parent.y;
        let d: string;
        let color: string;
        if (x1 === x2) {
          d = `M ${x1} ${y1} L ${x2} ${y2}`;
          color = laneColor(child.lane);
        } else if (pIdx === 0 || x2 < x1) {
          // Branch starts here / first parent in another lane: leave the child going
          // down in the child's lane, then turn into the parent's lane just above it.
          const turnY = y2 - ROW_HEIGHT / 2;
          const dir = x2 > x1 ? 1 : -1;
          d = `M ${x1} ${y1} L ${x1} ${turnY - r} Q ${x1} ${turnY} ${x1 + dir * r} ${turnY} L ${x2 - dir * r} ${turnY} Q ${x2} ${turnY} ${x2} ${turnY + r} L ${x2} ${y2}`;
          color = laneColor(pIdx === 0 ? child.lane : parent.lane);
        } else {
          // Merge: from the merge commit go sideways right away, then down the merged lane.
          const turnY = y1 + ROW_HEIGHT / 2;
          const dir = x2 > x1 ? 1 : -1;
          d = `M ${x1} ${y1} L ${x1} ${turnY - r} Q ${x1} ${turnY} ${x1 + dir * r} ${turnY} L ${x2 - dir * r} ${turnY} Q ${x2} ${turnY} ${x2} ${turnY + r} L ${x2} ${y2}`;
          color = laneColor(parent.lane);
        }
        out.push({
          d,
          color,
          fromRow: child.row,
          toRow: parent.row,
          lanes: [child.lane, parent.lane],
        });
      });
    }
    return out;
  }, [nodes, xGraph]);

  // Track viewport for virtualization and responsive columns.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () =>
      setViewport({ top: el.scrollTop, left: el.scrollLeft, height: el.clientHeight, width: el.clientWidth });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    el.addEventListener('scroll', update, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener('scroll', update);
    };
  }, []);

  const firstRow = Math.max(0, Math.floor(viewport.top / ROW_HEIGHT) - OVERSCAN_ROWS);
  const lastRow = Math.min(nodes.length - 1, Math.ceil((viewport.top + viewport.height) / ROW_HEIGHT) + OVERSCAN_ROWS);
  const visibleNodes = nodes.slice(firstRow, lastRow + 1);
  const visibleEdges = edges.filter((e) => e.toRow >= firstRow && e.fromRow <= lastRow);

  const scrollToRow = useCallback((row: number, behavior: ScrollBehavior = 'smooth') => {
    const el = scrollRef.current;
    if (!el) return;
    const top = row * ROW_HEIGHT;
    if (top < el.scrollTop + ROW_HEIGHT || top > el.scrollTop + el.clientHeight - 2 * ROW_HEIGHT) {
      el.scrollTo({ top: Math.max(0, top - el.clientHeight / 3), behavior });
    }
  }, []);

  // Keep the selected commit in view when it changes from outside (e.g. deep link).
  useEffect(() => {
    if (!selectedOid) return;
    const row = rowByOid.get(selectedOid);
    if (row !== undefined) scrollToRow(row);
  }, [selectedOid, rowByOid, scrollToRow]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (nodes.length === 0) return;
    const current = selectedOid ? rowByOid.get(selectedOid) ?? -1 : -1;
    let next: number | null = null;
    if (e.key === 'ArrowDown' || e.key === 'j') next = Math.min(nodes.length - 1, current + 1);
    else if (e.key === 'ArrowUp' || e.key === 'k') next = Math.max(0, current - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = nodes.length - 1;
    else if (e.key === 'PageDown') next = Math.min(nodes.length - 1, current + Math.floor(viewport.height / ROW_HEIGHT));
    else if (e.key === 'PageUp') next = Math.max(0, current - Math.floor(viewport.height / ROW_HEIGHT));
    if (next !== null && next >= 0) {
      e.preventDefault();
      onSelectCommit(nodes[next]!.oid);
      scrollToRow(next, 'auto');
    }
  };

  const goToLatest = () => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (nodes.length === 0) {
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

  const hovered = hoverRow !== null ? nodes[hoverRow] : null;
  const activeLane = hoverLane;

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', background: GRAPH_BG }}>
      {/* Sticky column header */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 28,
          zIndex: 3,
          background: '#010409',
          borderBottom: '1px solid #21262d',
          fontFamily: FONT_UI,
          fontSize: 11,
          fontWeight: 600,
          letterSpacing: 0.4,
          textTransform: 'uppercase',
          color: TEXT_MUTED,
          overflow: 'hidden',
        }}
      >
        <div style={{ position: 'relative', height: '100%', width: contentWidth, transform: `translateX(${-viewport.left}px)` }}>
          <span style={{ position: 'absolute', left: xSha, top: 8 }}>SHA</span>
          <span style={{ position: 'absolute', left: xMsg, top: 8 }}>Message</span>
          <span style={{ position: 'absolute', left: xAuthor, top: 8 }}>Author</span>
          <span style={{ position: 'absolute', left: xDate, top: 8 }}>Date</span>
          <span style={{ position: 'absolute', left: xGraph, top: 8 }}>Graph</span>
        </div>
      </div>

      <div
        ref={scrollRef}
        tabIndex={0}
        role="grid"
        aria-label="Commit history"
        aria-rowcount={nodes.length}
        onKeyDown={onKeyDown}
        onMouseLeave={() => {
          setHoverRow(null);
          setHoverLane(null);
        }}
        style={{
          position: 'absolute',
          top: 28,
          left: 0,
          right: 0,
          bottom: 0,
          overflow: 'auto',
          outline: 'none',
        }}
      >
        <svg
          width={contentWidth}
          height={contentHeight}
          style={{ display: 'block', fontFamily: FONT_UI }}
          onMouseMove={(e) => {
            const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
            const row = Math.floor((e.clientY - rect.top) / ROW_HEIGHT);
            setHoverRow(row >= 0 && row < nodes.length ? row : null);
            const n = nodes[row];
            const x = e.clientX - rect.left;
            setHoverLane(n && x >= xGraph ? n.lane : null);
          }}
        >
          {/* Row backgrounds (hover + selected) */}
          {visibleNodes.map((n) => {
            const isSel = n.oid === selectedOid;
            const isHover = n.row === hoverRow;
            if (!isSel && !isHover) return null;
            return (
              <rect
                key={`bg-${n.oid}`}
                x={0}
                y={n.row * ROW_HEIGHT}
                width={contentWidth}
                height={ROW_HEIGHT}
                fill={isSel ? ROW_SELECTED_BG : ROW_HOVER_BG}
              />
            );
          })}

          {/* Edges: background halo first so crossings stay readable, then the colored line */}
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            {visibleEdges.map((e, i) => (
              <path key={`h-${i}`} d={e.d} stroke={GRAPH_BG} strokeWidth={EDGE_HALO_WIDTH} />
            ))}
            {visibleEdges.map((e, i) => {
              const dim = activeLane !== null && !e.lanes.includes(activeLane);
              return (
                <path
                  key={`e-${i}`}
                  d={e.d}
                  stroke={e.color}
                  strokeWidth={EDGE_WIDTH}
                  strokeOpacity={dim ? 0.25 : 0.95}
                />
              );
            })}
          </g>

          {/* Rows: text + node */}
          {visibleNodes.map((n) => {
            const isSel = n.oid === selectedOid;
            const color = laneColor(n.lane);
            const y = n.row * ROW_HEIGHT;
            const cy = n.y;
            const subject = n.message.split('\n')[0] ?? '';
            const labels = tipLabels.get(n.oid) ?? [];
            const dimRow = activeLane !== null && n.lane !== activeLane;

            // Branch pills sit at the start of the message column.
            let pillX = xMsg;
            const pills = labels.slice(0, 2).map((b) => {
              const text = fitText(b, BRANCH_PILL_MAX - 14, PILL_FONT);
              const w = Math.min(BRANCH_PILL_MAX, Math.ceil(text.length * 6.6) + 14);
              const el = { b, text, x: pillX, w };
              pillX += w + 6;
              return el;
            });
            const extra = labels.length - pills.length;
            const msgX = pills.length ? pillX + (extra > 0 ? 30 : 0) : xMsg;
            const msgText = fitText(subject, xMsg + msgCol - msgX, MSG_FONT);
            const authorName = n.author?.user?.login ?? n.author?.name ?? '';
            const isMergeRow = n.isMerge;

            return (
              <g
                key={n.oid}
                role="row"
                aria-rowindex={n.row + 1}
                aria-selected={isSel}
                style={{ cursor: 'pointer' }}
                opacity={dimRow ? 0.45 : 1}
                onClick={() => {
                  onSelectCommit(n.oid);
                  scrollRef.current?.focus({ preventScroll: true });
                }}
              >
                {/* Invisible hit area for the whole row */}
                <rect x={0} y={y} width={contentWidth} height={ROW_HEIGHT} fill="transparent" />

                <text
                  x={xSha}
                  y={cy}
                  dy="0.35em"
                  fontFamily={FONT_MONO}
                  fontSize={12}
                  fill={isSel ? TEXT_PRIMARY : TEXT_SECONDARY}
                >
                  {n.abbreviatedOid}
                </text>

                {pills.map((p) => (
                  <g key={`pill-${p.b}`}>
                    <rect
                      x={p.x}
                      y={cy - 9}
                      width={p.w}
                      height={18}
                      rx={9}
                      fill={`${laneColor(n.lane)}26`}
                      stroke={laneColor(n.lane)}
                      strokeOpacity={0.7}
                    />
                    <text
                      x={p.x + p.w / 2}
                      y={cy}
                      dy="0.35em"
                      textAnchor="middle"
                      fontSize={11}
                      fontWeight={600}
                      fill={TEXT_PRIMARY}
                    >
                      <title>{p.b}</title>
                      {p.text}
                    </text>
                  </g>
                ))}
                {extra > 0 && (
                  <text x={pillX} y={cy} dy="0.35em" fontSize={11} fill={TEXT_MUTED}>
                    <title>{labels.slice(pills.length).join(', ')}</title>+{extra}
                  </text>
                )}

                <text
                  x={msgX}
                  y={cy}
                  dy="0.35em"
                  fontSize={13}
                  fill={isMergeRow && !isSel ? TEXT_MUTED : TEXT_PRIMARY}
                  fontWeight={isSel ? 600 : 400}
                >
                  <title>{subject}</title>
                  {msgText}
                </text>

                <text x={xAuthor} y={cy} dy="0.35em" fontSize={12} fill={TEXT_SECONDARY}>
                  {fitText(authorName, AUTHOR_COL, `12px ${FONT_UI}`)}
                </text>

                <text x={xDate} y={cy} dy="0.35em" fontSize={12} fill={TEXT_SECONDARY}>
                  <title>{formatFullDate(n.committedDate)}</title>
                  {formatDate(n.committedDate)}
                </text>

                {/* Node */}
                {isSel && (
                  <circle
                    cx={xGraph + n.x}
                    cy={cy}
                    r={NODE_RADIUS + 4}
                    fill="none"
                    stroke={color}
                    strokeWidth={2}
                    strokeOpacity={0.6}
                  />
                )}
                <circle
                  cx={xGraph + n.x}
                  cy={cy}
                  r={isMergeRow ? NODE_RADIUS - 1 : NODE_RADIUS}
                  fill={isMergeRow ? GRAPH_BG : color}
                  stroke={color}
                  strokeWidth={2}
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Hover card: author + full date + full message, next to the hovered row */}
      {hovered && (
        <div
          style={{
            position: 'absolute',
            left: Math.max(8, Math.min(xMsg + 24 - viewport.left, viewport.width - 380)),
            top: Math.min(
              28 + (hovered.row + 1) * ROW_HEIGHT - viewport.top + 4,
              28 + viewport.height - 110
            ),
            maxWidth: 360,
            pointerEvents: 'none',
            background: '#161b22',
            border: '1px solid #30363d',
            borderRadius: 8,
            padding: '8px 12px',
            boxShadow: '0 8px 24px rgba(1,4,9,0.6)',
            zIndex: 4,
            fontFamily: FONT_UI,
            fontSize: 12,
            color: TEXT_SECONDARY,
          }}
        >
          <div style={{ color: TEXT_PRIMARY, fontWeight: 600, marginBottom: 4, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {hovered.message.split('\n')[0]}
          </div>
          <div>
            {hovered.author?.name ?? 'Unknown'}
            {hovered.author?.user?.login ? ` (@${hovered.author.user.login})` : ''} · {formatFullDate(hovered.committedDate)}
          </div>
          <div style={{ marginTop: 2 }}>
            <span style={{ fontFamily: FONT_MONO }}>{hovered.abbreviatedOid}</span>
            <span style={{ color: '#3fb950', marginLeft: 8 }}>+{hovered.additions}</span>
            <span style={{ color: '#f85149', marginLeft: 6 }}>−{hovered.deletions}</span>
            {hovered.isMerge && <span style={{ color: '#a98bf5', marginLeft: 8 }}>merge</span>}
          </div>
        </div>
      )}

      {/* Back to latest */}
      <button
        onClick={goToLatest}
        title="Scroll to latest commit"
        aria-label="Scroll to latest commit"
        style={{
          position: 'absolute',
          bottom: 16,
          right: 20,
          height: 32,
          padding: '0 12px',
          display: viewport.top > ROW_HEIGHT * 3 ? 'flex' : 'none',
          alignItems: 'center',
          gap: 6,
          background: '#21262d',
          border: '1px solid #30363d',
          borderRadius: 16,
          color: TEXT_PRIMARY,
          fontSize: 12,
          cursor: 'pointer',
          zIndex: 5,
          boxShadow: '0 4px 12px rgba(1,4,9,0.5)',
        }}
      >
        ↑ Latest
      </button>
    </div>
  );
}
