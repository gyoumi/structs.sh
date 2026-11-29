import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { actualNodeDiameter, nodeDiameter } from '@/visualiser-src/common/constants';
import { HEAP_CAPACITY } from './heapState';

export const NODE_DIAMETER = nodeDiameter;
export const NODE_RADIUS = actualNodeDiameter / 2;
export const LEAF_STEP_X = 64;
export const LEVEL_GAP_Y = 76;
export const TREE_TOP_Y = 42;
export const TREE_ARRAY_GAP = 96;
export const CELL_SIZE = 38;
export const CELL_GAP = 4;
export const CELL_PITCH = CELL_SIZE + CELL_GAP;
export const INDEX_OFFSET_Y = 16;
export const INDEX_FONT_SIZE = 13;
export const NODE_VALUE_FONT_SIZE = 20;
export const CELL_VALUE_FONT_SIZE = 17;
export const FADE_MS = 350;
export const SWAP_MS = 550;
export const TREE_SWAP_ARC = 30;
export const ARRAY_SWAP_LANE = 44;
export const ARRAY_LIFT_FRACTION = 0.25;
export const CENTER_X = 340;
export const PADDING = 14;

export interface Point {
  x: number;
  y: number;
}

export interface EdgeLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const assertIntegerIn = (value: number, min: number, max: number, name: string): void => {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer from ${min} to ${max}, got ${value}`);
  }
};

/** The array index of the parent of `index`. */
export const parentIndex = (index: number): number => Math.floor((index - 1) / 2);

/** The tree level of `index`: 0 for the root, 3 for indices 7 to 14. */
export const depthOf = (index: number): number => Math.floor(Math.log2(index + 1));

/** The centre of the tree node for `index` in a 4-level complete binary tree. */
export const treeNodeCenter = (index: number): Point => {
  assertIntegerIn(index, 0, HEAP_CAPACITY - 1, 'index');
  const depth = depthOf(index);
  const count = 2 ** depth;
  const offset = index - (count - 1);
  const step = LEAF_STEP_X * 2 ** (3 - depth);
  return {
    x: CENTER_X + (offset - (count - 1) / 2) * step,
    y: TREE_TOP_Y + depth * LEVEL_GAP_Y,
  };
};

/** The edge from the parent of `childIndex` to it, meeting each node at its circumference. */
export const treeEdgeCoords = (childIndex: number): EdgeLine => {
  assertIntegerIn(childIndex, 1, HEAP_CAPACITY - 1, 'childIndex');
  const from = treeNodeCenter(parentIndex(childIndex));
  const to = treeNodeCenter(childIndex);
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const dx = ((to.x - from.x) / length) * NODE_RADIUS;
  const dy = ((to.y - from.y) / length) * NODE_RADIUS;
  return { x1: from.x + dx, y1: from.y + dy, x2: to.x - dx, y2: to.y - dy };
};

/** The top of the array strip, below the deepest tree level holding `slotCount` keys. */
export const arrayTopY = (slotCount: number): number => {
  assertIntegerIn(slotCount, 1, HEAP_CAPACITY, 'slotCount');
  return TREE_TOP_Y + depthOf(slotCount - 1) * LEVEL_GAP_Y + NODE_RADIUS + TREE_ARRAY_GAP;
};

/** The top-left corner of array cell `index` in a strip of `slotCount` cells centred on `CENTER_X`. */
export const arrayCellPos = (index: number, slotCount: number): Point => {
  assertIntegerIn(slotCount, 1, HEAP_CAPACITY, 'slotCount');
  assertIntegerIn(index, 0, slotCount - 1, 'index');
  const stripWidth = slotCount * CELL_SIZE + (slotCount - 1) * CELL_GAP;
  const left = CENTER_X - stripWidth / 2;
  return { x: left + index * CELL_PITCH, y: arrayTopY(slotCount) };
};

/** The centre of array cell `index`. */
export const arrayCellCenter = (index: number, slotCount: number): Point => {
  const pos = arrayCellPos(index, slotCount);
  return { x: pos.x + CELL_SIZE / 2, y: pos.y + CELL_SIZE / 2 };
};

/** The centre of the index label under array cell `index`. */
export const arrayIndexLabelPos = (index: number, slotCount: number): Point => {
  const pos = arrayCellPos(index, slotCount);
  return { x: pos.x + CELL_SIZE / 2, y: pos.y + CELL_SIZE + INDEX_OFFSET_Y };
};

const nodeBox = (index: number): Box => {
  const { x, y } = treeNodeCenter(index);
  return {
    left: x - NODE_RADIUS,
    top: y - NODE_RADIUS,
    right: x + NODE_RADIUS,
    bottom: y + NODE_RADIUS,
  };
};

const cellBox = (index: number, slotCount: number): Box => {
  const { x, y } = arrayCellPos(index, slotCount);
  return {
    left: x,
    top: y,
    right: x + CELL_SIZE,
    bottom: y + CELL_SIZE + INDEX_OFFSET_Y + INDEX_FONT_SIZE / 2,
  };
};

const paddedBounds = (boxes: readonly Box[]): DrawingBounds => {
  const left = Math.min(...boxes.map((box) => box.left));
  const top = Math.min(...boxes.map((box) => box.top));
  const right = Math.max(...boxes.map((box) => box.right));
  const bottom = Math.max(...boxes.map((box) => box.bottom));
  return {
    x: left - PADDING,
    y: top - PADDING,
    width: right - left + 2 * PADDING,
    height: bottom - top + 2 * PADDING,
  };
};

const indexBoxes = (index: number, slotCount: number): Box[] => [
  nodeBox(index),
  cellBox(index, slotCount),
];

const heapBoxes = (count: number): Box[] =>
  Array.from({ length: count }, (_, i) => indexBoxes(i, count)).flat();

/** Everything a heap of `count` keys draws, or null for an empty heap. */
export const stepBounds = (count: number): DrawingBounds | null => {
  assertIntegerIn(count, 0, HEAP_CAPACITY, 'count');
  if (count === 0) return null;
  return paddedBounds(heapBoxes(count));
};

/** The tree nodes and array cells for `indices`, or the whole heap when `indices` is empty. */
export const stepFocus = (count: number, indices: readonly number[]): DrawingBounds | null => {
  assertIntegerIn(count, 0, HEAP_CAPACITY, 'count');
  for (let i = 0; i < indices.length; i++) {
    if (!(i in indices)) throw new RangeError(`indices has a hole at index ${i}`);
    assertIntegerIn(indices[i], 0, count - 1, 'index');
  }
  if (count === 0) return null;
  if (indices.length === 0) return stepBounds(count);
  return paddedBounds(indices.flatMap((index) => indexBoxes(index, count)));
};

/** Eases `u` from 0 to 1 with no speed at either end. */
export const smoothstep = (u: number): number => u * u * (3 - 2 * u);

const lerp = (from: number, to: number, t: number): number => from + (to - from) * t;

/**
 * Where an array cell moving from `fromX` to `toX` sits at `pos`: it lifts into `lane` (negative is
 * up) above `baseY`, glides across, then lands, easing each phase.
 */
export const arraySwapPoint = (
  fromX: number,
  toX: number,
  baseY: number,
  lane: number,
  pos: number
): Point => {
  if (pos <= ARRAY_LIFT_FRACTION) {
    return { x: fromX, y: baseY + lane * smoothstep(pos / ARRAY_LIFT_FRACTION) };
  }
  if (pos < 1 - ARRAY_LIFT_FRACTION) {
    const glide = smoothstep((pos - ARRAY_LIFT_FRACTION) / (1 - 2 * ARRAY_LIFT_FRACTION));
    return { x: lerp(fromX, toX, glide), y: baseY + lane };
  }
  const land = smoothstep((pos - (1 - ARRAY_LIFT_FRACTION)) / ARRAY_LIFT_FRACTION);
  return { x: toX, y: baseY + lane * (1 - land) };
};

const bezierPoint = (p0: Point, p1: Point, p2: Point, t: number): Point => {
  const [a, b, c] = [(1 - t) ** 2, 2 * (1 - t) * t, t ** 2];
  return { x: a * p0.x + b * p1.x + c * p2.x, y: a * p0.y + b * p1.y + c * p2.y };
};

/**
 * Where a tree node swapping between slots `lo` and `hi` sits at `pos`, starting at `lo` when
 * `startsAtLo`. Bottom-level parent-child swaps curve apart so neither node crosses another.
 */
export const treeSwapPoint = (lo: number, hi: number, startsAtLo: boolean, pos: number): Point => {
  assertIntegerIn(lo, 0, HEAP_CAPACITY - 1, 'lo');
  assertIntegerIn(hi, lo + 1, HEAP_CAPACITY - 1, 'hi');
  const from = treeNodeCenter(lo);
  const to = treeNodeCenter(hi);
  const t = smoothstep(pos);
  if (depthOf(hi) === 3 && parentIndex(hi) === lo) {
    const side = to.x < from.x ? -1 : 1;
    return startsAtLo
      ? bezierPoint(from, { x: from.x + side * 64, y: from.y - 84 }, to, t)
      : bezierPoint(to, { x: from.x - side * 36, y: from.y - 36 }, from, t);
  }
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const nx = -dy / len;
  const ny = dx / len;
  const arc = TREE_SWAP_ARC * Math.sin(Math.PI * t);
  return startsAtLo
    ? { x: from.x + dx * t + nx * arc, y: from.y + dy * t + ny * arc }
    : { x: to.x - dx * t - nx * arc, y: to.y - dy * t - ny * arc };
};

const SLIDE_TO_CENTRE_FRACTION = 0.45;
const SLIDE_RIGHT_FRACTION = 0.3;

/** The `x` a key moving to the root from the right side swings out to, or null when it needs none. */
const moveLastRightX = (from: number): number | null => {
  if (from === 6) return 575;
  return from >= 11 ? 610 : null;
};

/**
 * Where the last key, moving from tree slot `from` to the root, sits at `pos`. Its path keeps more
 * than `2 * NODE_RADIUS` from every node that stays put.
 */
export const moveLastTreePoint = (from: number, pos: number): Point => {
  assertIntegerIn(from, 1, HEAP_CAPACITY - 1, 'from');
  const start = treeNodeCenter(from);
  const rightX = moveLastRightX(from);
  if (rightX !== null) {
    if (pos <= SLIDE_RIGHT_FRACTION) {
      return { x: lerp(start.x, rightX, smoothstep(pos / SLIDE_RIGHT_FRACTION)), y: start.y };
    }
    const t = smoothstep((pos - SLIDE_RIGHT_FRACTION) / (1 - SLIDE_RIGHT_FRACTION));
    const [a, b, c] = [(1 - t) ** 2, 2 * (1 - t) * t, t ** 2];
    return { x: (a + b) * rightX + c * CENTER_X, y: a * start.y + (b + c) * TREE_TOP_Y };
  }
  if (from === 3 || from >= 7) {
    if (pos <= SLIDE_TO_CENTRE_FRACTION) {
      return { x: lerp(start.x, CENTER_X, smoothstep(pos / SLIDE_TO_CENTRE_FRACTION)), y: start.y };
    }
    const rise = smoothstep((pos - SLIDE_TO_CENTRE_FRACTION) / (1 - SLIDE_TO_CENTRE_FRACTION));
    return { x: CENTER_X, y: lerp(start.y, TREE_TOP_Y, rise) };
  }
  const end = treeNodeCenter(0);
  const t = smoothstep(pos);
  return { x: lerp(start.x, end.x, t), y: lerp(start.y, end.y, t) };
};

/** The heap of `from + 1` keys, widened to hold the swing out of `moveLastTreePoint(from, pos)`. */
export const moveLastBounds = (from: number): DrawingBounds => {
  assertIntegerIn(from, 1, HEAP_CAPACITY - 1, 'from');
  const bounds = paddedBounds(heapBoxes(from + 1));
  const rightX = moveLastRightX(from);
  if (rightX === null) return bounds;
  const right = rightX + NODE_RADIUS + PADDING;
  return { ...bounds, width: Math.max(bounds.width, right - bounds.x) };
};
