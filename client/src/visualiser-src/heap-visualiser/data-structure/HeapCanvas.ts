import { Circle, G, Rect, Runner, SVG, Svg, Text } from '@svgdotjs/svg.js';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { HEAP_CAPACITY } from '../util/heapState';
import {
  CELL_SIZE,
  CELL_VALUE_FONT_SIZE,
  FADE_MS,
  INDEX_FONT_SIZE,
  NODE_DIAMETER,
  NODE_VALUE_FONT_SIZE,
  SWAP_MS,
  arrayCellCenter,
  arrayCellPos,
  arrayIndexLabelPos,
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

const centredText = (parent: G, content: string, x: number, y: number, size: number): Text =>
  parent
    .plain(content)
    .attr({ x, y, 'text-anchor': 'middle', 'dominant-baseline': 'middle' })
    .font({ family: canvasTheme.fontFamily, size })
    .fill(canvasTheme.ink);

const drawEdges = (canvas: Svg, count: number): void => {
  const edges = canvas.group().attr('data-heap-edges', '');
  for (let i = 1; i < count; i++) {
    const { x1, y1, x2, y2 } = treeEdgeCoords(i);
    edges
      .line(x1, y1, x2, y2)
      .attr('data-heap-edge', String(i))
      .stroke({ color: canvasTheme.ink, width: 2.5, linecap: 'round' });
  }
};

const drawNode = (nodes: G, key: number, index: number) => {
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

const drawCell = (cells: G, key: number, index: number, slotCount: number) => {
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

/** Clears the canvas and draws `items` as a complete tree with the array strip under it. */
export const drawHeap = (items: readonly number[]): HeapView => {
  if (items.length > HEAP_CAPACITY) {
    throw new RangeError(`A heap holds at most ${HEAP_CAPACITY} keys, got ${items.length}`);
  }
  for (let i = 0; i < items.length; i++) {
    if (!(i in items)) throw new RangeError(`items has a hole at index ${i}`);
  }
  const canvas = SVG(getCanvasTarget().canvas) as Svg;
  canvas.clear();
  const slotCount = items.length;
  if (slotCount === 0) return { slotCount: 0, items: [] };

  drawEdges(canvas, slotCount);
  const nodes = canvas.group().attr('data-heap-nodes', '');
  const nodeViews = items.map((key, i) => drawNode(nodes, key, i));

  const array = canvas.group().attr('data-heap-array', '');
  const indices = array.group().attr('data-heap-indices', '');
  for (let i = 0; i < slotCount; i++) {
    const { x, y } = arrayIndexLabelPos(i, slotCount);
    centredText(indices, String(i), x, y, INDEX_FONT_SIZE).attr('data-heap-index', String(i));
  }
  const cells = array.group().attr('data-heap-cells', '');
  const cellViews = items.map((key, i) => drawCell(cells, key, i, slotCount));

  return {
    slotCount,
    items: items.map((key, i) => ({ key, ...nodeViews[i], ...cellViews[i] })),
  };
};

/** Colours the tree node and array cell at `index` in `tone`, or back to plain for null. */
export const highlightIndex = (
  view: HeapView,
  index: number,
  tone: HeapHighlightTone | null,
  durationMs: number = FADE_MS
): Runner[] => {
  assertIndex(view, index, 'index');
  const item = view.items[index];
  const shape =
    tone === null
      ? { fill: canvasTheme.nodeFill, stroke: canvasTheme.ink }
      : { fill: canvasTheme[tone], stroke: canvasTheme[tone] };
  const text = { fill: tone === null ? canvasTheme.ink : canvasTheme.onAccent };
  return [
    item.nodeCircle.animate(durationMs).attr(shape),
    item.nodeText.animate(durationMs).attr(text),
    item.cellRect.animate(durationMs).attr(shape),
    item.cellText.animate(durationMs).attr(text),
  ];
};

const moveItem = (item: HeapItemView, to: number, slotCount: number, durationMs: number) => {
  const node = treeNodeCenter(to);
  const cell = arrayCellPos(to, slotCount);
  const centre = arrayCellCenter(to, slotCount);
  return [
    item.nodeCircle.animate(durationMs).attr({ cx: node.x, cy: node.y }),
    item.nodeText.animate(durationMs).attr({ x: node.x, y: node.y }),
    item.cellRect.animate(durationMs).attr({ x: cell.x, y: cell.y }),
    item.cellText.animate(durationMs).attr({ x: centre.x, y: centre.y }),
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
    ...moveItem(itemA, b, view.slotCount, durationMs),
    ...moveItem(itemB, a, view.slotCount, durationMs),
  ];
};
