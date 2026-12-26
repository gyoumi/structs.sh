import type { DrawnLists } from './drawLists';
import type { Curve, Spot } from './listArrows';

const FIRST_BASELINE_BELOW_NODE = 74;
const BASELINE_STEP = 20;
const GAP_BETWEEN_NAMES = 6;
const TEXT_ASCENT = 14;
const TEXT_DESCENT = 4;
const ARROW_CLEARANCE = 7;
const NODE_RADIUS = 26;
const MARKER_HALF_WIDTH = 7;
const MARKER_TOP_OFFSET = 26;
const MARKER_BOTTOM_OFFSET = 53;
const CURVE_SAMPLES = 96;

export type NameSpot = { x: number; y: number };

type PlacedName = NameSpot & { name: string; width: number };

type Box = { left: number; right: number; top: number; bottom: number };

const cubicAt = ([p0, p1, p2, p3]: Curve, t: number): Spot => {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
};

const samplesOf = (curve: Curve): Spot[] =>
  Array.from({ length: CURVE_SAMPLES + 1 }, (_, i) => cubicAt(curve, i / CURVE_SAMPLES));

type NodesByKey = ReadonlyMap<string, DrawnLists['nodes'][number]>;

/**
 * Whether an arrow joins from a lower row. Goes by its nodes' rows, not its curve's ends: a circle's
 * arrow back ends a little higher than it starts.
 */
const isFromBelow = (
  { from, to }: DrawnLists['arrows'][number],
  nodeByKey: NodesByKey
): boolean => {
  const start = nodeByKey.get(from);
  const end = nodeByKey.get(to);
  return start !== undefined && end !== undefined && start.y > end.y;
};

const isHorizontalStraight = ([p0, p1, p2, p3]: Curve): boolean =>
  p0.y === p1.y && p1.y === p2.y && p2.y === p3.y;

const staticObstacles = (lists: DrawnLists, nodeByKey: NodesByKey): Box[] => {
  const boxes: Box[] = [];

  lists.nodes.forEach(({ x, y }) => {
    boxes.push({
      left: x - NODE_RADIUS,
      right: x + NODE_RADIUS,
      top: y - NODE_RADIUS,
      bottom: y + NODE_RADIUS,
    });
  });

  lists.arrows.forEach((arrow) => {
    const { curve } = arrow;
    if (isHorizontalStraight(curve)) {
      const [{ y }] = curve;
      boxes.push({
        left: Math.min(curve[0].x, curve[3].x),
        right: Math.max(curve[0].x, curve[3].x),
        top: y - ARROW_CLEARANCE,
        bottom: y + ARROW_CLEARANCE,
      });
      return;
    }
    if (isFromBelow(arrow, nodeByKey)) return;
    samplesOf(curve).forEach((p) => {
      boxes.push({
        left: p.x - ARROW_CLEARANCE,
        right: p.x + ARROW_CLEARANCE,
        top: p.y - ARROW_CLEARANCE,
        bottom: p.y + ARROW_CLEARANCE,
      });
    });
  });

  lists.names.forEach(({ key, names }) => {
    if (names.length === 0) return;
    const node = nodeByKey.get(key);
    if (node === undefined) return;
    boxes.push({
      left: node.x - MARKER_HALF_WIDTH,
      right: node.x + MARKER_HALF_WIDTH,
      top: node.y + MARKER_TOP_OFFSET,
      bottom: node.y + MARKER_BOTTOM_OFFSET,
    });
  });

  return boxes;
};

const namesOverlap = (a: PlacedName, b: PlacedName): boolean =>
  Math.abs(a.y - b.y) < BASELINE_STEP &&
  Math.abs(a.x - b.x) < (a.width + b.width) / 2 + GAP_BETWEEN_NAMES;

const nameBox = ({ x, y, width }: PlacedName): Box => ({
  left: x - width / 2,
  right: x + width / 2,
  top: y - TEXT_ASCENT,
  bottom: y + TEXT_DESCENT,
});

const boxesOverlap = (a: Box, b: Box): boolean =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

const fitBetweenFences = (
  nodeX: number,
  widest: number,
  bandTop: number,
  bandBottom: number,
  upwardSamples: readonly Spot[]
): number | null => {
  const inBand = upwardSamples.filter((s) => s.y >= bandTop && s.y <= bandBottom);
  let x = nodeX;

  let leftFence = -Infinity;
  inBand.forEach((s) => {
    if (s.x <= nodeX && s.x >= x - widest / 2 - ARROW_CLEARANCE) {
      leftFence = Math.max(leftFence, s.x + ARROW_CLEARANCE);
    }
  });
  if (leftFence > x - widest / 2) {
    x = leftFence + widest / 2;
  }

  let rightFence = Infinity;
  inBand.forEach((s) => {
    if (s.x > nodeX && s.x <= x + widest / 2 + ARROW_CLEARANCE) {
      rightFence = Math.min(rightFence, s.x - ARROW_CLEARANCE);
    }
  });
  if (rightFence < x + widest / 2) {
    if (rightFence - leftFence < widest) return null;
    x = rightFence - widest / 2;
    inBand.forEach((s) => {
      if (s.x <= nodeX && s.x >= x - widest / 2 - ARROW_CLEARANCE) {
        leftFence = Math.max(leftFence, s.x + ARROW_CLEARANCE);
      }
    });
    if (leftFence > x - widest / 2) return null;
  }

  return x;
};

/**
 * Where each list pointer name goes: stacked below its node's marker triangle, clear of arrows from
 * below, neighbouring names, and lower-row circles, straight arrows, and markers.
 */
export const listNameSpots = (
  lists: DrawnLists,
  widthOf: (name: string) => number
): Map<string, NameSpot> => {
  const placed: PlacedName[] = [];
  const nodeByKey = new Map(lists.nodes.map((node) => [node.key, node]));
  const upwardSamples = lists.arrows
    .filter((arrow) => isFromBelow(arrow, nodeByKey))
    .flatMap(({ curve }) => samplesOf(curve));
  const obstacles = staticObstacles(lists, nodeByKey);

  lists.names.forEach(({ key, names }) => {
    if (names.length === 0) return;
    const node = nodeByKey.get(key);
    if (node === undefined) return;

    const widths = names.map(widthOf);
    const widest = Math.max(...widths);
    let topBaseline = node.y + FIRST_BASELINE_BELOW_NODE;

    for (;;) {
      const bottomBaseline = topBaseline + (names.length - 1) * BASELINE_STEP;
      const x = fitBetweenFences(
        node.x,
        widest,
        topBaseline - TEXT_ASCENT,
        bottomBaseline + TEXT_DESCENT,
        upwardSamples
      );
      if (x !== null) {
        const baseline = topBaseline;
        const stack: PlacedName[] = names.map((name, index) => ({
          name,
          width: widths[index],
          x,
          y: baseline + index * BASELINE_STEP,
        }));
        const blocked =
          stack.some((item) => placed.some((other) => namesOverlap(item, other))) ||
          stack.some((item) => obstacles.some((box) => boxesOverlap(nameBox(item), box)));
        if (!blocked) {
          placed.push(...stack);
          break;
        }
      }
      topBaseline += BASELINE_STEP;
    }
  });

  return new Map(placed.map(({ name, x, y }) => [name, { x, y }]));
};
