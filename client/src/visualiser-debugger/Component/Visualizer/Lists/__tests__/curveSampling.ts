import type { Curve, Spot } from './listsTestKit';

// Curves as polylines, and where polylines cross or come close, for the
// promises listProperties.ts checks (docs/structs-compiler.md, section 17).

const pointAt = ([p0, p1, p2, p3]: Curve, t: number): Spot => {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
};

/** The curve as a polyline of pieces no longer than about 2 units. */
export const sample = (curve: Curve): Spot[] => {
  const hull = curve
    .slice(1)
    .reduce((sum, p, i) => sum + Math.hypot(p.x - curve[i].x, p.y - curve[i].y), 0);
  const pieces = Math.max(16, Math.ceil(hull / 2));
  return Array.from({ length: pieces + 1 }, (_, i) => pointAt(curve, i / pieces));
};

const cross = (o: Spot, a: Spot, b: Spot) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** Whether two pieces cross, not counting ones that only touch. */
const piecesCross = (a: Spot, b: Spot, c: Spot, d: Spot) => {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
};

type Box = { left: number; right: number; top: number; bottom: number };
const boxOf = (points: Spot[]): Box => ({
  left: Math.min(...points.map((p) => p.x)),
  right: Math.max(...points.map((p) => p.x)),
  top: Math.min(...points.map((p) => p.y)),
  bottom: Math.max(...points.map((p) => p.y)),
});
const boxesMeet = (a: Box, b: Box) =>
  a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;

/** A point where two sampled curves cross, or null. */
export const crossing = (a: Spot[], b: Spot[]): Spot | null => {
  if (!boxesMeet(boxOf(a), boxOf(b))) return null;
  for (let i = 1; i < a.length; i += 1) {
    const pieceBox = boxOf([a[i - 1], a[i]]);
    for (let j = 1; j < b.length; j += 1) {
      const meet = boxesMeet(pieceBox, boxOf([b[j - 1], b[j]]));
      if (meet && piecesCross(a[i - 1], a[i], b[j - 1], b[j])) return a[i];
    }
  }
  return null;
};

/** The least distance from `point` to the polyline. */
export const distanceTo = (points: Spot[], point: Spot) => {
  let least = Infinity;
  for (let i = 1; i < points.length; i += 1) {
    const [a, b] = [points[i - 1], points[i]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const t = Math.max(
      0,
      Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1))
    );
    least = Math.min(least, Math.hypot(a.x + t * dx - point.x, a.y + t * dy - point.y));
  }
  return least;
};
