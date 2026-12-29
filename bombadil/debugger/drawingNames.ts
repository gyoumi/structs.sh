// Shared pointer-name ownership and binary-tree graph matching for Bombadil's
// debugger specs on the new SVG.js canvas (`#debugger-lists-canvas` and
// `#debugger-trees-canvas`). Mirrors `e2e/support/debugger-picture.ts` so
// Bombadil and Playwright agree on how names attach to nodes.

import type { Curve } from './viewHome.ts';

export type Point = { x: number; y: number };
export type PositionedName = { name: string; x: number; y: number; width: number };
export type DrawnListArrow = { x1: number; y1: number; x2: number; y2: number; arrowhead: boolean; curve: Curve };
export type DrawnTreeLine = { x1: number; y1: number; x2: number; y2: number; arrowhead: boolean };

export const NEAR = 3;
/** In canvas units (`LIST_SCALE = 2`): `nodePathWidth = 52 + 50 = 102`, doubled = 204. */
const NODE_GAP = 204;
/** `NODE_RADIUS = 26 * 2 = 52`, `ARROW_END_RADIUS = (26 + 7.5) * 2 = 67`. */
const NODE_RADIUS = 52;
const ARROW_END_RADIUS = 67;
const BACK_ARC_MIN_RISE = 80;
const DIAG_START = NODE_RADIUS * Math.SQRT1_2;
const DIAG_END = ARROW_END_RADIUS * Math.SQRT1_2;
const JOIN_LANE_MIN = 80;
const JOIN_LANE_MAX = 148;
const JOIN_LANE_BEND = 28;
/** Joining arrows arrive at `180 - min(45, 65 / count) * nth` degrees (115°..180°); allow 2° rounding slack. */
const JOIN_MIN_ANGLE_DEG = 113;
const JOIN_MAX_ANGLE_DEG = 179;

export const near = (a: number, b: number): boolean => Math.abs(a - b) <= NEAR;

export const isStraightListArrow = (arrow: DrawnListArrow, a: Point, b: Point): boolean => {
  const [p0, p1, p2, p3] = arrow.curve;
  return (
    near(a.y, b.y) && near(b.x - a.x, NODE_GAP) &&
    near(p0.x, a.x + NODE_RADIUS) && near(p0.y, a.y) &&
    near(p3.x, b.x - ARROW_END_RADIUS) && near(p3.y, b.y) &&
    near(p1.x, p0.x + (p3.x - p0.x) / 3) && near(p1.y, a.y) &&
    near(p2.x, p0.x + (2 * (p3.x - p0.x)) / 3) && near(p2.y, a.y)
  );
};

export const isJoiningListArrow = (arrow: DrawnListArrow, a: Point, b: Point): boolean => {
  const [p0, p1, p2, p3] = arrow.curve;
  if (
    !(a.y > b.y + NEAR && near(b.x - a.x, NODE_GAP) &&
      near(p0.x, a.x + NODE_RADIUS) && near(p0.y, a.y) &&
      near(Math.hypot(p3.x - b.x, p3.y - b.y), ARROW_END_RADIUS) &&
      p3.x < b.x - NEAR && p3.y > b.y + NEAR)
  ) return false;
  const angleDeg = (Math.atan2(p3.y - b.y, p3.x - b.x) * 180) / Math.PI;
  if (angleDeg < JOIN_MIN_ANGLE_DEG || angleDeg > JOIN_MAX_ANGLE_DEG) return false;
  const laneX = p2.x - a.x;
  if (laneX < JOIN_LANE_MIN - NEAR || laneX > JOIN_LANE_MAX + NEAR) return false;
  if (!near(p1.y, a.y) || !near(p1.x - p2.x, JOIN_LANE_BEND)) return false;
  const expectedP2Y = b.y + ((p2.x - b.x) / (p3.x - b.x)) * (p3.y - b.y);
  return Math.abs(p2.y - expectedP2Y) <= NEAR + 1;
};

export const isBackListArrow = (arrow: DrawnListArrow, a: Point, b: Point): boolean =>
  near(a.y, b.y) && b.x <= a.x + NEAR &&
  near(arrow.x1, a.x - DIAG_START) && near(arrow.y1, a.y - DIAG_START) &&
  near(arrow.x2, b.x + DIAG_END) && near(arrow.y2, b.y - DIAG_END) &&
  Math.min(arrow.curve[1].y, arrow.curve[2].y) < a.y - BACK_ARC_MIN_RISE;

export function treeLineMatches(line: DrawnTreeLine, a: Point, b: Point): boolean {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < 1) return false;
  const ux = (b.x - a.x) / length;
  const uy = (b.y - a.y) / length;
  return (
    near(line.x1, a.x + NODE_RADIUS * ux) && near(line.y1, a.y + NODE_RADIUS * uy) &&
    near(line.x2, b.x - ARROW_END_RADIUS * ux) && near(line.y2, b.y - ARROW_END_RADIUS * uy)
  );
}

const BASELINE_STEP = 40;
const LIST_MARKER_Y = 54;
const LIST_FIRST_BASELINE = 148;
const LIST_X_REACH_MARGIN = 16;
const TREE_LAST_BASELINE = 68;
const TREE_NAME_REACH = 36;

/** Names in the same x column whose baselines step by BASELINE_STEP: one stack on one node. */
function stackOf(names: readonly PositionedName[], name: PositionedName, xTolerance: number): PositionedName[] {
  const column = names.filter((other) => Math.abs(other.x - name.x) <= xTolerance).sort((a, b) => a.y - b.y);
  const at = column.indexOf(name);
  if (at < 0) return [name];
  let top = at;
  let bottom = at;
  while (top > 0 && Math.abs(column[top].y - column[top - 1].y - BASELINE_STEP) <= 2) top -= 1;
  while (bottom < column.length - 1 && Math.abs(column[bottom + 1].y - column[bottom].y - BASELINE_STEP) <= 2) bottom += 1;
  return column.slice(top, bottom + 1);
}

/** Whether a list node has a visible pointer marker tip below its circle. */
export const hasMarkerUnder = (node: Point, markers: readonly Point[]): boolean =>
  markers.some((marker) => Math.abs(marker.x - node.x) <= 3 && Math.abs(marker.y - (node.y + LIST_MARKER_Y)) <= 4);

/** Index of the list node owning `name` (mirroring listNameSpots.ts / debugger-picture.ts), or -1. */
export function listNameOwnerIndex(
  nodes: readonly Point[],
  markers: readonly Point[],
  names: readonly PositionedName[],
  name: PositionedName,
): number {
  const stack = stackOf(names, name, 2);
  const topBaseline = Math.min(...stack.map((s) => s.y));
  const widest = Math.max(...stack.map((s) => s.width));
  const candidates = nodes
    .map((node, index) => ({ node, index }))
    .filter(({ node }) => {
      if (topBaseline < node.y + LIST_FIRST_BASELINE - 2) return false;
      const drops = (topBaseline - (node.y + LIST_FIRST_BASELINE)) / BASELINE_STEP;
      if (drops <= -0.05 || Math.abs(drops - Math.round(drops)) >= 0.05) return false;
      return Math.abs(name.x - node.x) <= widest / 2 + LIST_X_REACH_MARGIN;
    });
  if (candidates.length === 0) return -1;
  if (candidates.length === 1) return candidates[0].index;
  const centered = candidates.filter(({ node }) => Math.abs(name.x - node.x) <= 2);
  const pool = centered.length > 0 ? centered : candidates;
  if (pool.length === 1) return pool[0].index;
  return [...pool].sort(
    (a, b) =>
      Math.abs(topBaseline - (a.node.y + LIST_FIRST_BASELINE)) - Math.abs(topBaseline - (b.node.y + LIST_FIRST_BASELINE)) ||
      Number(hasMarkerUnder(b.node, markers)) - Number(hasMarkerUnder(a.node, markers)) ||
      Math.abs(name.x - a.node.x) - Math.abs(name.x - b.node.x),
  )[0].index;
}

/** Parent node index in the row just above `index`, nearest in x (mirroring nameSpots.ts). */
function parentIndexOf(index: number, nodes: readonly Point[], edges: readonly (readonly [number, number])[]): number {
  const node = nodes[index];
  const above = nodes.filter((other) => other.y < node.y - 1).map((other) => other.y);
  if (above.length === 0) return -1;
  const rowAbove = Math.max(...above);
  const parents = edges
    .filter(([, to]) => to === index)
    .map(([from]) => from)
    .filter((from) => Math.abs(nodes[from].y - rowAbove) < 1)
    .sort((a, b) => Math.abs(nodes[a].x - node.x) - Math.abs(nodes[b].x - node.x));
  return parents[0] ?? -1;
}

/** Index of the tree node owning `name` (mirroring nameSpots.ts / debugger-picture.ts), or -1. */
export function treeNameOwnerIndex(
  nodes: readonly Point[],
  edges: readonly (readonly [number, number])[],
  names: readonly PositionedName[],
  name: PositionedName,
): number {
  const stack = stackOf(names, name, 2);
  const shift = Math.max(0, Math.max(...stack.map((s) => s.width)) / 2 - TREE_NAME_REACH);
  const lowest = Math.max(...stack.map((s) => s.y));
  const owners = nodes
    .map((node, index) => ({ node, index }))
    .filter(({ node, index }) => {
      const parent = parentIndexOf(index, nodes, edges);
      const x = node.x + (parent >= 0 ? shift * Math.sign(Math.round(node.x - nodes[parent].x)) : 0);
      const lifts = (node.y - lowest - TREE_LAST_BASELINE) / BASELINE_STEP;
      return Math.abs(name.x - x) <= 3 && lifts > -0.05 && Math.abs(lifts - Math.round(lifts)) < 0.05;
    });
  return owners.length === 1 ? owners[0].index : -1;
}

export type BinaryEdge = { from: number; to: number; side: 'left' | 'right' | null };
export type BinaryGraph = {
  nodes: readonly { text: string; names: readonly string[] }[];
  edges: readonly BinaryEdge[];
};

export const describeBinary = (graph: BinaryGraph): string =>
  JSON.stringify({
    nodes: graph.nodes.map((n) => (n.names.length > 0 ? `${n.text}<-${n.names.join(',')}` : n.text)).sort(),
    edges: graph.edges.map((e) => `${graph.nodes[e.from].text}->${graph.nodes[e.to].text}${e.side ? `(${e.side})` : ''}`).sort(),
  });

const nodeKey = (node: BinaryGraph['nodes'][number]): string => `${node.text}::${[...node.names].sort().join(',')}`;

function edgeSignature(edges: readonly BinaryEdge[], mapNode: (index: number) => number): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { from, to } of edges) {
    const key = `${mapNode(from)}->${mapNode(to)}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

function sameCounts(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
}

function canReach(edges: readonly BinaryEdge[], start: number, target: number): boolean {
  const seen = new Set<number>([start]);
  const stack = [start];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    for (const { from, to } of edges) {
      if (from !== cur) continue;
      if (to === target) return true;
      if (!seen.has(to)) {
        seen.add(to);
        stack.push(to);
      }
    }
  }
  return false;
}

/**
 * Exact labeled directed-multigraph isomorphism between `expected` and `actual`
 * (N <= 6 in Bombadil's drawing programs). Ordinary acyclic tree child edges
 * strictly require their left/right side; shared children and cycle edges allow
 * any side.
 */
export function sameBinaryGraph(expected: BinaryGraph, actual: BinaryGraph): boolean {
  const n = expected.nodes.length;
  if (actual.nodes.length !== n || expected.edges.length !== actual.edges.length) return false;
  if (n === 0) return true;
  const expectedKeys = expected.nodes.map(nodeKey);
  const actualKeys = actual.nodes.map(nodeKey);
  const expectedInDegree = expected.nodes.map((_, i) => expected.edges.filter((e) => e.to === i).length);
  const actualCounts = edgeSignature(actual.edges, (i) => i);
  const actualSides = new Map<string, ('left' | 'right' | null)[]>();
  for (const { from, to, side } of actual.edges) {
    const key = `${from}->${to}`;
    actualSides.set(key, [...(actualSides.get(key) ?? []), side]);
  }
  const used = new Array<boolean>(n).fill(false);
  const perm = new Array<number>(n).fill(-1);

  const checkSides = (): boolean =>
    expected.edges.every(({ from, to, side }) => {
      if (side === null || expectedInDegree[to] !== 1) return true;
      const cyclic = canReach(expected.edges, to, from);
      const sides = actualSides.get(`${perm[from]}->${perm[to]}`) ?? [];
      return sides.every((actualSide) => (cyclic ? actualSide === null || actualSide === side : actualSide === side));
    });

  const search = (i: number): boolean => {
    if (i === n) return sameCounts(edgeSignature(expected.edges, (idx) => perm[idx]), actualCounts) && checkSides();
    for (let j = 0; j < n; j += 1) {
      if (used[j] || expectedKeys[i] !== actualKeys[j]) continue;
      used[j] = true;
      perm[i] = j;
      if (search(i + 1)) return true;
      used[j] = false;
    }
    return false;
  };
  return search(0);
}
