import type { CanvasTarget } from '@/visualiser-src/common/canvasTarget';

// Reading GraphicalLists' pointer markers off the stage, frame by frame, for
// GraphicalLists.markers.test.ts (docs/structs-compiler.md, section 18).

export const FRAME_MS = 1000 / 60;

export type Seen = { x: number; y: number; opacity: number };

export type Spot = { x: number; y: number };

const round = (n: number, places = 1) => Math.round(n * 10 ** places) / 10 ** places;

const opacityOf = (el: Element | null): number => {
  if (el === null || el.tagName.toLowerCase() === 'svg') return 1;
  const own = el.getAttribute('opacity');
  return (own === null || own === '' ? 1 : Number(own)) * opacityOf(el.parentElement);
};

const translateOf = (el: Element) => {
  const transform = el.getAttribute('transform') ?? '';
  const matrix = /matrix\(([^)]+)\)/.exec(transform);
  if (matrix) {
    const parts = matrix[1].split(/[\s,]+/).map(Number);
    return { dx: parts[4] ?? 0, dy: parts[5] ?? 0 };
  }
  const translate = /translate\(\s*([^,\s)]+)(?:[\s,]+([^)]+))?\)/.exec(transform);
  if (translate) return { dx: Number(translate[1]), dy: Number(translate[2] ?? 0) };
  return { dx: 0, dy: 0 };
};

const bySpot = (a: Seen, b: Seen) => a.x - b.x || a.y - b.y || a.opacity - b.opacity;

/** Every pointer marker on the stage, hidden ones too, as the node spot it sits under. */
export const markersOn = (target: CanvasTarget): Seen[] =>
  [...document.querySelector(target.canvas)!.querySelectorAll('g[data-pointer-marker="true"]')]
    .map((g) => {
      const { dx, dy } = translateOf(g);
      return { x: round(dx + 25), y: round(dy - 26), opacity: round(opacityOf(g), 3) };
    })
    .sort(bySpot);

export const visible = (seen: Seen[]) => seen.filter(({ opacity }) => opacity > 0.001);
export const describeSeen = (seen: Seen[]) =>
  seen.length === 0 ? 'none' : seen.map((m) => `(${m.x},${m.y}) opacity ${m.opacity}`).join(', ');
export const isAt = (m: Seen, spot: Spot) => m.x === spot.x && m.y === spot.y;

/** How far a marker is off the line through `from` and `to`. */
const distanceOff = (m: Seen, from: Spot, to: Spot) => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return Math.abs(dx * (m.y - from.y) - dy * (m.x - from.x)) / Math.hypot(dx, dy);
};

/** Strictly between `from` and `to` on the line joining them, give or take the rounding to 0.1. */
export const isStrictlyBetween = (m: Seen, from: Spot, to: Spot) => {
  const inside = (v: number, a: number, b: number) =>
    a === b ? v === a : v > Math.min(a, b) && v < Math.max(a, b);
  return inside(m.x, from.x, to.x) && inside(m.y, from.y, to.y) && distanceOff(m, from, to) <= 0.1;
};
export const isOnSegment = (m: Seen, from: Spot, to: Spot) =>
  isAt(m, from) || isAt(m, to) || isStrictlyBetween(m, from, to);

/** Each frame that `ok` rejects, with what was drawn then. */
export const badFrames = (frames: Seen[][], ok: (shown: Seen[]) => boolean) =>
  frames.flatMap((seen, i) =>
    ok(visible(seen))
      ? []
      : [`frame ${i + 1} (${round((i + 1) * FRAME_MS, 0)} ms): ${describeSeen(visible(seen))}`]
  );

export const someFrame = (frames: Seen[][], ok: (m: Seen) => boolean) =>
  frames.some((seen) => visible(seen).some(ok));
export const solidAt = (shown: Seen[], spot: Spot) =>
  shown.some((m) => isAt(m, spot) && m.opacity === 1);
export const seenAll = (frames: Seen[][]) =>
  frames.map((f) => describeSeen(visible(f))).join(' | ');
