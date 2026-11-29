import { Circle, G, Line, Rect, Runner, SVG, Svg, Text } from '@svgdotjs/svg.js';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { HEAP_CAPACITY } from '../util/heapState';
import {
  ARRAY_SWAP_LANE,
  CELL_SIZE,
  CELL_VALUE_FONT_SIZE,
  FADE_MS,
  INDEX_FONT_SIZE,
  NODE_DIAMETER,
  NODE_VALUE_FONT_SIZE,
  SWAP_MS,
  TREE_SWAP_ARC,
  type Point,
  arrayCellCenter,
  arrayCellPos,
  arrayIndexLabelPos,
  arraySwapPoint,
  treeEdgeCoords,
  treeNodeCenter,
} from '../util/layout';

export { stepBounds, stepFocus } from '../util/layout';

export type HeapHighlightTone = 'accent' | 'compare' | 'pointer' | 'danger';

/** The drawn tree node and array cell for one key. */
export interface HeapItemView {
  key: number;
  nodeGroup: G;
  nodeCircle: Circle;
  nodeText: Text;
  cellGroup: G;
  cellRect: Rect;
  cellText: Text;
}

/** The drawn heap, with its items in array order. */
export interface HeapView {
  readonly slotCount: number;
  items: HeapItemView[];
}

/** The layer groups a heap draws into, back to front, all inside `rootGroup`. */
export interface HeapLayers {
  rootGroup: G;
  edgesGroup: G;
  nodesGroup: G;
  indicesGroup: G;
  cellsGroup: G;
}

/** A drawn heap that operations keep changing, with its edges (child `i` at `i - 1`) and index labels. */
export interface HeapScene extends HeapView, HeapLayers {
  slotCount: number;
  canvas: Svg;
  edgeLines: Line[];
  indexLabels: Text[];
}

/** Text centred on (`x`, `y`) in the canvas font and ink. */
export const centredText = (parent: G, content: string, x: number, y: number, size: number): Text =>
  parent
    .plain(content)
    .attr({ x, y, 'text-anchor': 'middle', 'dominant-baseline': 'middle' })
    .font({ family: canvasTheme.fontFamily, size })
    .fill(canvasTheme.ink);

/** Adds empty layer groups to the end of `canvas`. */
export const addLayers = (canvas: Svg): HeapLayers => {
  const rootGroup = canvas.group().attr('data-heap', '');
  const edgesGroup = rootGroup.group().attr('data-heap-edges', '');
  const nodesGroup = rootGroup.group().attr('data-heap-nodes', '');
  const array = rootGroup.group().attr('data-heap-array', '');
  const indicesGroup = array.group().attr('data-heap-indices', '');
  const cellsGroup = array.group().attr('data-heap-cells', '');
  return { rootGroup, edgesGroup, nodesGroup, indicesGroup, cellsGroup };
};

/** Draws the edge from the parent of `index` to it. */
export const drawEdge = (edges: G, index: number): Line => {
  const { x1, y1, x2, y2 } = treeEdgeCoords(index);
  return edges
    .line(x1, y1, x2, y2)
    .attr('data-heap-edge', String(index))
    .stroke({ color: canvasTheme.ink, width: 2.5, linecap: 'round' });
};

/** Draws the label under array cell `index` of a strip of `slotCount` cells. */
export const drawIndexLabel = (indices: G, index: number, slotCount: number): Text => {
  const { x, y } = arrayIndexLabelPos(index, slotCount);
  return centredText(indices, String(index), x, y, INDEX_FONT_SIZE).attr(
    'data-heap-index',
    String(index)
  );
};

/** Draws the tree node for `key` at slot `index`. */
export const drawNode = (nodes: G, key: number, index: number) => {
  const { x, y } = treeNodeCenter(index);
  const nodeGroup = nodes.group().attr({ 'data-heap-node': '', 'data-heap-key': String(key) });
  const nodeCircle = nodeGroup
    .circle(NODE_DIAMETER)
    .attr({ cx: x, cy: y, 'data-heap-node-shape': '' })
    .fill(canvasTheme.nodeFill)
    .stroke({ color: canvasTheme.ink, width: 2 });
  const nodeText = centredText(nodeGroup, String(key), x, y, NODE_VALUE_FONT_SIZE).attr(
    'data-heap-node-value',
    ''
  );
  return { nodeGroup, nodeCircle, nodeText };
};

/** Draws the array cell for `key` at `index` of a strip of `slotCount` cells. */
export const drawCell = (cells: G, key: number, index: number, slotCount: number) => {
  const pos = arrayCellPos(index, slotCount);
  const centre = arrayCellCenter(index, slotCount);
  const cellGroup = cells.group().attr({ 'data-heap-cell': '', 'data-heap-key': String(key) });
  const cellRect = cellGroup
    .rect(CELL_SIZE, CELL_SIZE)
    .attr({ x: pos.x, y: pos.y, rx: 5, ry: 5, 'data-heap-cell-shape': '' })
    .fill(canvasTheme.nodeFill)
    .stroke({ color: canvasTheme.ink, width: 2 });
  const cellText = centredText(
    cellGroup,
    String(key),
    centre.x,
    centre.y,
    CELL_VALUE_FONT_SIZE
  ).attr('data-heap-cell-value', '');
  return { cellGroup, cellRect, cellText };
};

const assertIndex = (view: HeapView, index: number, name: string): void => {
  if (!Number.isInteger(index) || index < 0 || index >= view.items.length) {
    throw new RangeError(
      `${name} must be an integer from 0 to ${view.items.length - 1}, got ${index}`
    );
  }
};

/** Clears the canvas and draws `items` as a scene that operations can change. */
export const createHeapScene = (items: readonly number[]): HeapScene => {
  if (items.length > HEAP_CAPACITY) {
    throw new RangeError(`A heap holds at most ${HEAP_CAPACITY} keys, got ${items.length}`);
  }
  for (let i = 0; i < items.length; i++) {
    if (!(i in items)) throw new RangeError(`items has a hole at index ${i}`);
  }
  const canvas = SVG(getCanvasTarget().canvas) as Svg;
  canvas.clear();
  const layers = addLayers(canvas);
  const slotCount = items.length;
  const nodeViews = items.map((key, i) => drawNode(layers.nodesGroup, key, i));
  const cellViews = items.map((key, i) => drawCell(layers.cellsGroup, key, i, slotCount));
  return {
    ...layers,
    canvas,
    slotCount,
    items: items.map((key, i) => ({ key, ...nodeViews[i], ...cellViews[i] })),
    edgeLines: items.slice(1).map((_, i) => drawEdge(layers.edgesGroup, i + 1)),
    indexLabels: items.map((_, i) => drawIndexLabel(layers.indicesGroup, i, slotCount)),
  };
};

/** Clears the canvas and draws `items` as a complete tree with the array strip under it. */
export const drawHeap = (items: readonly number[]): HeapView => {
  const { slotCount, items: drawn } = createHeapScene(items);
  return { slotCount, items: drawn };
};

const itemTones = new WeakMap<HeapItemView, HeapHighlightTone | null>();

const shapeColours = (tone: HeapHighlightTone | null) =>
  tone === null
    ? { fill: canvasTheme.nodeFill, stroke: canvasTheme.ink }
    : { fill: canvasTheme[tone], stroke: canvasTheme[tone] };

const textColours = (tone: HeapHighlightTone | null) => ({
  fill: tone === null ? canvasTheme.ink : canvasTheme.onAccent,
});

/** Colours the tree node and array cell at `index` in `tone`, or back to plain for null. */
export const highlightIndex = (
  view: HeapView,
  index: number,
  tone: HeapHighlightTone | null,
  durationMs: number = FADE_MS
): Runner[] => {
  assertIndex(view, index, 'index');
  const item = view.items[index];
  const fromTone = itemTones.get(item) ?? null;
  itemTones.set(item, tone);
  const toneAt = (pos: number) => (pos === 0 ? fromTone : tone);
  return [
    item.nodeCircle.animate(durationMs).during((pos: number) => {
      item.nodeCircle.attr(shapeColours(toneAt(pos)));
    }),
    item.nodeText.animate(durationMs).during((pos: number) => {
      item.nodeText.attr(textColours(toneAt(pos)));
    }),
    item.cellRect.animate(durationMs).during((pos: number) => {
      item.cellRect.attr(shapeColours(toneAt(pos)));
    }),
    item.cellText.animate(durationMs).during((pos: number) => {
      item.cellText.attr(textColours(toneAt(pos)));
    }),
  ];
};

const treeSwapPoint = (lo: number, hi: number, startsAtLo: boolean, pos: number): Point => {
  const from = treeNodeCenter(lo);
  const to = treeNodeCenter(hi);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const nx = -dy / len;
  const ny = dx / len;
  const arc = TREE_SWAP_ARC * Math.sin(Math.PI * pos);
  return startsAtLo
    ? { x: from.x + dx * pos + nx * arc, y: from.y + dy * pos + ny * arc }
    : { x: to.x - dx * pos - nx * arc, y: to.y - dy * pos - ny * arc };
};

const swapRunners = (
  item: HeapItemView,
  from: number,
  to: number,
  slotCount: number,
  durationMs: number
): Runner[] => {
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const startsAtLo = from === lo;
  const fromCell = arrayCellPos(from, slotCount);
  const toX = arrayCellPos(to, slotCount).x;
  const lane = startsAtLo ? -ARRAY_SWAP_LANE : -2 * ARRAY_SWAP_LANE;
  const cellAt = (pos: number) => arraySwapPoint(fromCell.x, toX, fromCell.y, lane, pos);
  return [
    item.nodeCircle.animate(durationMs).during((pos: number) => {
      if (pos > 0 && pos < 1 && item.nodeGroup.node.nextSibling !== null) item.nodeGroup.front();
      const { x, y } = treeSwapPoint(lo, hi, startsAtLo, pos);
      item.nodeCircle.attr({ cx: x, cy: y });
    }),
    item.nodeText.animate(durationMs).during((pos: number) => {
      const { x, y } = treeSwapPoint(lo, hi, startsAtLo, pos);
      item.nodeText.attr({ x, y });
    }),
    item.cellRect.animate(durationMs).during((pos: number) => {
      const { x, y } = cellAt(pos);
      item.cellRect.attr({ x, y });
    }),
    item.cellText.animate(durationMs).during((pos: number) => {
      const { x, y } = cellAt(pos);
      item.cellText.attr({ x: x + CELL_SIZE / 2, y: y + CELL_SIZE / 2 });
    }),
  ];
};

/** Swaps the keys at `a` and `b` in `view`, moving both tree nodes and both array cells at once. */
export const swapIndices = (
  view: HeapView,
  a: number,
  b: number,
  durationMs: number = SWAP_MS
): Runner[] => {
  assertIndex(view, a, 'a');
  assertIndex(view, b, 'b');
  if (a === b) return [];
  const itemA = view.items[a];
  const itemB = view.items[b];
  view.items[a] = itemB;
  view.items[b] = itemA;
  return [
    ...swapRunners(itemA, a, b, view.slotCount, durationMs),
    ...swapRunners(itemB, b, a, view.slotCount, durationMs),
  ];
};
