import type { Element, Runner, Text } from '@svgdotjs/svg.js';
import { HEAP_CAPACITY } from '../util/heapState';
import {
  ARRAY_LIFT_FRACTION,
  ARRAY_SWAP_LANE,
  CELL_SIZE,
  FADE_MS,
  INDEX_OFFSET_Y,
  SWAP_MS,
  type Point,
  arrayCellPos,
  arraySwapPoint,
  arrayTopY,
  moveLastTreePoint,
  smoothstep,
} from '../util/layout';
import {
  type HeapItemView,
  type HeapScene,
  addLayers,
  drawCell,
  drawEdge,
  drawIndexLabel,
  drawNode,
} from './HeapCanvas';

type Path = (pos: number) => Point;

const APPEAR_FROM = 0.5;

const lerpPoint = (from: Point, to: Point, t: number): Point => ({
  x: from.x + (to.x - from.x) * t,
  y: from.y + (to.y - from.y) * t,
});

const labelPoint = (cell: Point): Point => ({
  x: cell.x + CELL_SIZE / 2,
  y: cell.y + CELL_SIZE + INDEX_OFFSET_Y,
});

const fade = (element: Element, durationMs: number, opacityAt: (pos: number) => number): Runner =>
  element.animate(durationMs).during((pos: number) => {
    element.opacity(opacityAt(pos));
  });

const moveCell = (item: HeapItemView, path: Path, durationMs: number): Runner[] => [
  item.cellRect.animate(durationMs).during((pos: number) => {
    const { x, y } = path(pos);
    item.cellRect.attr({ x, y });
  }),
  item.cellText.animate(durationMs).during((pos: number) => {
    const { x, y } = path(pos);
    item.cellText.attr({ x: x + CELL_SIZE / 2, y: y + CELL_SIZE / 2 });
  }),
];

const moveLabel = (label: Text, cellPath: Path, durationMs: number): Runner =>
  label.animate(durationMs).during((pos: number) => {
    label.attr(labelPoint(cellPath(pos)));
  });

/** The path of cell `index` as the strip goes from `fromCount` to `toCount` cells, eased by `ease`. */
const slotPath =
  (index: number, fromCount: number, toCount: number, ease: (pos: number) => number): Path =>
  (pos) =>
    lerpPoint(arrayCellPos(index, fromCount), arrayCellPos(index, toCount), ease(pos));

/** A runner that only takes up time, for steps with nothing to move. */
export const paceStep = (scene: HeapScene, durationMs: number = FADE_MS): Runner =>
  scene.canvas.animate(durationMs).during(() => {});

/**
 * Appends `key` at the end of the heap: the strip widens to make room over the first half, then the
 * new node, edge, cell and index label fade in.
 */
export const appendToHeap = (
  scene: HeapScene,
  key: number,
  durationMs: number = FADE_MS
): Runner[] => {
  const index = scene.slotCount;
  if (index >= HEAP_CAPACITY) throw new RangeError(`A heap holds at most ${HEAP_CAPACITY} keys`);
  const count = index + 1;
  const widen = (pos: number) => smoothstep(Math.min(pos / APPEAR_FROM, 1));
  const shifts = scene.items.flatMap((item, i) => {
    const path = slotPath(i, index, count, widen);
    return [...moveCell(item, path, durationMs), moveLabel(scene.indexLabels[i], path, durationMs)];
  });
  const node = drawNode(scene.nodesGroup, key, index);
  const cell = drawCell(scene.cellsGroup, key, index, count);
  const label = drawIndexLabel(scene.indicesGroup, index, count);
  const edge = index > 0 ? drawEdge(scene.edgesGroup, index) : null;
  const appearing: Element[] = [node.nodeGroup, cell.cellGroup, label];
  if (edge !== null) {
    appearing.push(edge);
    scene.edgeLines.push(edge);
  }
  appearing.forEach((element) => element.opacity(0));
  scene.items.push({ key, ...node, ...cell });
  scene.indexLabels.push(label);
  scene.slotCount = count;
  const opacityAt = (pos: number) =>
    smoothstep(Math.max(0, (pos - APPEAR_FROM) / (1 - APPEAR_FROM)));
  return [...shifts, ...appearing.map((element) => fade(element, durationMs, opacityAt))];
};

/** Fades out the only key in the heap, leaving it empty. */
export const removeOnlyKey = (scene: HeapScene, durationMs: number = FADE_MS): Runner[] => {
  if (scene.items.length !== 1) {
    throw new RangeError(`removeOnlyKey needs exactly one key, got ${scene.items.length}`);
  }
  const [item] = scene.items;
  const fading: Element[] = [item.nodeGroup, item.cellGroup, ...scene.indexLabels];
  scene.items = [];
  scene.edgeLines = [];
  scene.indexLabels = [];
  scene.slotCount = 0;
  return fading.map((element) => fade(element, durationMs, (pos) => 1 - smoothstep(pos)));
};

/** Moves the node along `moveLastTreePoint`, in front of every other node while it travels. */
const moveNodeToRoot = (scene: HeapScene, item: HeapItemView, from: number, durationMs: number) => {
  const { nodeGroup, nodeCircle, nodeText } = item;
  const restingNext = nodeGroup.node.nextSibling;
  return [
    nodeCircle.animate(durationMs).during((pos: number) => {
      if (pos > 0 && pos < 1) {
        if (nodeGroup.node.nextSibling !== null) nodeGroup.front();
      } else if (nodeGroup.node.nextSibling !== restingNext) {
        scene.nodesGroup.node.insertBefore(nodeGroup.node, restingNext);
      }
      const { x, y } = moveLastTreePoint(from, pos);
      nodeCircle.attr({ cx: x, cy: y });
    }),
    nodeText.animate(durationMs).during((pos: number) => {
      nodeText.attr(moveLastTreePoint(from, pos));
    }),
  ];
};

/**
 * Moves the last key, at `from`, into the root's place as the old root fades out. The other cells
 * close up along the row while the moving cell lifts over them to slot 0.
 */
export const moveLastToRoot = (
  scene: HeapScene,
  from: number,
  durationMs: number = SWAP_MS
): Runner[] => {
  if (!Number.isInteger(from) || from < 1 || from !== scene.items.length - 1) {
    throw new RangeError(`from must be the last index, ${scene.items.length - 1}, got ${from}`);
  }
  const oldCount = from + 1;
  const { items, edgeLines, indexLabels } = scene;
  const [root] = items;
  const last = items[from];
  const fromY = arrayTopY(oldCount);
  const toY = arrayTopY(from);
  const rowY = (pos: number) => fromY + (toY - fromY) * smoothstep(pos);
  const closeUp = (i: number): Path => {
    const path = slotPath(i, oldCount, from, smoothstep);
    return (pos) => ({ x: path(pos).x, y: rowY(pos) });
  };
  const fromX = arrayCellPos(from, oldCount).x;
  const toX = arrayCellPos(0, from).x;
  const lift: Path = (pos) => arraySwapPoint(fromX, toX, rowY(pos), -ARRAY_SWAP_LANE, pos);
  const rootOpacity = (pos: number) => 1 - smoothstep(Math.min(pos / ARRAY_LIFT_FRACTION, 1));

  const runners = [
    fade(root.nodeGroup, durationMs, rootOpacity),
    fade(root.cellGroup, durationMs, rootOpacity),
    fade(edgeLines[from - 1], durationMs, (pos) => 1 - smoothstep(pos)),
    fade(indexLabels[from], durationMs, (pos) => 1 - smoothstep(pos)),
    ...moveNodeToRoot(scene, last, from, durationMs),
    ...items.slice(1, from).flatMap((item, i) => moveCell(item, closeUp(i + 1), durationMs)),
    ...indexLabels.slice(0, from).map((label, i) => moveLabel(label, closeUp(i), durationMs)),
    ...moveCell(last, lift, durationMs),
  ];
  scene.items = [last, ...items.slice(1, from)];
  scene.edgeLines = edgeLines.slice(0, from - 1);
  scene.indexLabels = indexLabels.slice(0, from);
  scene.slotCount = from;
  return runners;
};

/** Fades the whole heap out and gives the scene fresh, empty layers to rebuild into. */
export const clearForRebuild = (scene: HeapScene, durationMs: number = FADE_MS): Runner[] => {
  if (scene.items.length === 0) return [paceStep(scene, durationMs)];
  const oldRoot = scene.rootGroup;
  const layers = addLayers(scene.canvas);
  const newRoot = layers.rootGroup.opacity(0);
  Object.assign(scene, layers, { slotCount: 0, items: [], edgeLines: [], indexLabels: [] });
  return [
    fade(oldRoot, durationMs, (pos) => 1 - smoothstep(pos)),
    fade(newRoot, durationMs, (pos) => (pos === 0 ? 0 : 1)),
  ];
};
