// Shared visual constants for the commit and network graphs.
// Colors are tuned for the #0d1117 / #161b22 dark background:
// every lane color has >= 4:1 contrast, text colors meet WCAG 4.5:1.

export const GRAPH_BG = '#0d1117';

export const TEXT_PRIMARY = '#e6edf3';
export const TEXT_SECONDARY = '#9198a1';
export const TEXT_MUTED = '#8b949e';
export const ROW_HOVER_BG = 'rgba(177, 186, 196, 0.08)';
export const ROW_SELECTED_BG = 'rgba(56, 139, 253, 0.16)';

export const FONT_UI =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif";
export const FONT_MONO = "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace";

/**
 * Lane palette (colorblind-aware, Okabe-Ito / Paul Tol based, lightened for dark mode).
 * Lane 0 is reserved for the default branch.
 */
export const LANE_COLORS = [
  '#58a6ff', // default branch: blue
  '#f0a83a', // orange
  '#3fb68b', // bluish green
  '#d488c1', // reddish purple
  '#e8d44d', // yellow
  '#ef6f7d', // rose
  '#66ccee', // cyan
  '#a98bf5', // violet
];

export function laneColor(lane: number): string {
  return LANE_COLORS[((lane % LANE_COLORS.length) + LANE_COLORS.length) % LANE_COLORS.length]!;
}

/** Stroke widths: lines are drawn on top of a wider background "halo" so crossings stay readable. */
export const EDGE_WIDTH = 2;
export const EDGE_HALO_WIDTH = 6;

/** Measure text width once per font using a shared canvas (for truncation without DOM reflow). */
let measureCtx: CanvasRenderingContext2D | null = null;
export function measureText(text: string, font: string): number {
  if (!measureCtx) {
    measureCtx = document.createElement('canvas').getContext('2d');
  }
  if (!measureCtx) return text.length * 7;
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
}

/** Truncate text with an ellipsis so it fits in maxWidth pixels for the given CSS font. */
export function fitText(text: string, maxWidth: number, font: string): string {
  if (maxWidth <= 0) return '';
  if (measureText(text, font) <= maxWidth) return text;
  const ell = '…';
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measureText(text.slice(0, mid) + ell, font) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? text.slice(0, lo) + ell : '';
}
