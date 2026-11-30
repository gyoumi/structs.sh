import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { actualNodeDiameter } from '@/visualiser-src/common/constants';
import { canvasPadding, lineDiffY } from '@/visualiser-src/common/settings';
import { boxWidth, textCy, whitespace } from '@/visualiser-src/sorting-visualiser/util/constants';
import { getCx, getX, getY } from '@/visualiser-src/sorting-visualiser/util/helpers';
import { HEAP_CAPACITY } from './heapState';

export interface Point {
  x: number;
  y: number;
}

/** The deepest level a heap of 15 keys uses: slots 7 to 14. */
const LEAF_DEPTH = 3;

/** Two bar pitches, so eight leaves span the same width as fifteen bars. */
const LEAF_PITCH = 2 * (boxWidth + whitespace);

/** The tallest bar a heap can hold, since keys run from 0 to 99. */
const TALLEST_KEY = 99;

/** The gap between the deepest used level's circles and the top of a key-99 bar. */
const TREE_BARS_GAP = 40;

const NODE_RADIUS = actualNodeDiameter / 2;

/** Half the height and width counted for a value number or index label around its anchor. */
const TEXT_HALF = 8;

/** Where index labels sit in the bars group, under the value numbers. */
export const indexLabelY = textCy + 22;

/** The root sits over the middle of a full row of 15 bars. */
const ROOT: Point = {
  x: (getX(0) + getX(HEAP_CAPACITY - 1) + boxWidth) / 2,
  y: canvasPadding,
};

const isIntegerIn = (value: number, min: number, max: number): boolean =>
  Number.isInteger(value) && value >= min && value <= max;

const assertIntegerIn = (value: number, min: number, max: number, name: string): void => {
  if (!isIntegerIn(value, min, max)) {
    throw new RangeError(`${name} must be an integer from ${min} to ${max}, got ${value}`);
  }
};

/** The tree level of slot `index`: 0 for the root, 3 for slots 7 to 14. */
const depthOf = (index: number): number => Math.floor(Math.log2(index + 1));

/** The centre of slot `index` (0 to 14) in a four-level complete tree. */
export const treeSlot = (index: number): Point => {
  assertIntegerIn(index, 0, HEAP_CAPACITY - 1, 'slot');
  const depth = depthOf(index);
  const width = 2 ** depth;
  const step = LEAF_PITCH * 2 ** (LEAF_DEPTH - depth);
  const column = index - (width - 1);
  return {
    x: ROOT.x + (column - (width - 1) / 2) * step,
    y: ROOT.y + depth * lineDiffY,
  };
};

/** The translate of the bars group that puts a row of `count` bars under the tree. */
export const barsOffset = (count: number): Point => {
  assertIntegerIn(count, 1, HEAP_CAPACITY, 'count');
  const rowMiddle = (getX(0) + getX(count - 1) + boxWidth) / 2;
  const deepest = treeSlot(count - 1).y + NODE_RADIUS;
  return {
    x: ROOT.x - rowMiddle,
    y: deepest + TREE_BARS_GAP - getY(TALLEST_KEY),
  };
};

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const around = (x: number, y: number, half: number): Box => ({
  left: x - half,
  top: y - half,
  right: x + half,
  bottom: y + half,
});

const nodeBox = (index: number): Box => {
  const { x, y } = treeSlot(index);
  return around(x, y, NODE_RADIUS);
};

/** The bar at `index`, as tall as a key-99 bar, and its value number, with the group at `offset`. */
const barBoxes = (index: number, offset: Point): Box[] => [
  {
    left: getX(index) + offset.x,
    top: getY(TALLEST_KEY) + offset.y,
    right: getX(index) + boxWidth + offset.x,
    bottom: textCy - 10 + offset.y,
  },
  around(getCx(index) + offset.x, textCy + offset.y, TEXT_HALF),
];

const labelBox = (index: number, offset: Point): Box =>
  around(getCx(index) + offset.x, indexLabelY + offset.y, TEXT_HALF);

/** The node, bar, number and index label at `index` in a heap of `count` keys. */
const keyBoxes = (index: number, count: number): Box[] => {
  const offset = barsOffset(count);
  return [nodeBox(index), ...barBoxes(index, offset), labelBox(index, offset)];
};

const boundsOf = (boxes: readonly Box[]): DrawingBounds => {
  const left = Math.min(...boxes.map((box) => box.left));
  const top = Math.min(...boxes.map((box) => box.top));
  const right = Math.max(...boxes.map((box) => box.right));
  const bottom = Math.max(...boxes.map((box) => box.bottom));
  return { x: left, y: top, width: right - left, height: bottom - top };
};

const toBox = (bounds: DrawingBounds): Box => ({
  left: bounds.x,
  top: bounds.y,
  right: bounds.x + bounds.width,
  bottom: bounds.y + bounds.height,
});

/** The whole drawing of a heap of `count` keys at rest, or null for an empty heap. */
export const stepBounds = (count: number): DrawingBounds | null => {
  assertIntegerIn(count, 0, HEAP_CAPACITY, 'count');
  if (count === 0) return null;
  return boundsOf(Array.from({ length: count }, (_, i) => keyBoxes(i, count)).flat());
};

/** The nodes, bars and labels at `indices` in a heap of `count` keys, or the whole heap for none. */
export const stepFocus = (count: number, indices: readonly number[]): DrawingBounds | null => {
  assertIntegerIn(count, 0, HEAP_CAPACITY, 'count');
  for (let i = 0; i < indices.length; i++) {
    if (!(i in indices)) throw new RangeError(`indices has a hole at ${i}`);
    assertIntegerIn(indices[i], 0, Math.max(count - 1, 0), 'index');
  }
  if (count === 0) return null;
  if (indices.length === 0) return stepBounds(count);
  return boundsOf(indices.flatMap((index) => keyBoxes(index, count)));
};

/**
 * What a step that changes the count from `from` to `to` keys needs in view: both resting drawings,
 * plus the bar and index label at `index` (the one entering or leaving) at both group offsets.
 */
export const countChangeBounds = (
  from: number,
  to: number,
  index: number,
  offsets: readonly Point[]
): DrawingBounds | null => {
  const resting = [stepBounds(from), stepBounds(to)].filter((b): b is DrawingBounds => b !== null);
  const moving = offsets.flatMap((offset) => [...barBoxes(index, offset), labelBox(index, offset)]);
  return boundsOf([...resting.map(toBox), ...moving]);
};
