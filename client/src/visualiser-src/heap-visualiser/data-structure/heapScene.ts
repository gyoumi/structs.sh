import { G, Line, SVG, Svg, Text } from '@svgdotjs/svg.js';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { getPointerStartEndCoordinates } from '@/visualiser-src/common/helpers';
import BSTAnimationProducer from '@/visualiser-src/binary-search-tree-visualiser/animation-producer/BSTAnimationProducer';
import GraphicalBSTNode from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalBSTNode';
import GraphicalSortsElement from '@/visualiser-src/sorting-visualiser/data-structure/GraphicalSortsElement';
import { placeBlock } from '@/visualiser-src/sorting-visualiser/animation-producer/sortsRunners';
import { textAttributes } from '@/visualiser-src/sorting-visualiser/util/constants';
import { getCx } from '@/visualiser-src/sorting-visualiser/util/helpers';
import { HEAP_CAPACITY } from '../util/heapState';
import { type Point, barsOffset, indexLabelY, treeSlot } from '../util/layout';

/** The drawn heap: one tree node, bar and index label per key, in array order. */
export interface HeapScene {
  nodes: GraphicalBSTNode[];
  bars: GraphicalSortsElement[];
  indexLabels: Text[];
}

/** The groups a scene draws into, and where the bars group is once every planned step has played. */
interface SceneGroups {
  edges: G;
  bars: G;
  barsAt: Point;
}

const groups = new WeakMap<HeapScene, SceneGroups>();

/** The last slot whose node has child slots. */
const LAST_PARENT_SLOT = (HEAP_CAPACITY - 1 - 1) / 2;

export const sceneGroups = (scene: HeapScene): SceneGroups => {
  const found = groups.get(scene);
  if (found === undefined) throw new Error('This heap scene was not made by drawHeap');
  return found;
};

/** Sets the translate of the bars group. */
export const placeBars = (barsGroup: G, at: Point): void => {
  barsGroup.attr('transform', `translate(${at.x}, ${at.y})`);
};

const plot = (line: Line, from: Point, to: Point): void => {
  const [[x1, y1], [x2, y2]] = getPointerStartEndCoordinates(from.x, from.y, to.x, to.y);
  line.plot(x1, y1, x2, y2);
};

/** Plots the edges that leave slot `index` to its child slots. A bottom-level slot has none. */
export const plotSlotEdges = (node: GraphicalBSTNode, index: number): void => {
  if (index > LAST_PARENT_SLOT) return;
  const from = treeSlot(index);
  plot(node.leftLineTarget, from, treeSlot(2 * index + 1));
  plot(node.rightLineTarget, from, treeSlot(2 * index + 2));
};

/** Plots a childless node's edges as the never-shown stubs BST's `createNode` draws. */
const plotStubs = (node: GraphicalBSTNode): void => {
  const from = { x: node.x, y: node.y };
  const [lx, ly] = BSTAnimationProducer.childCoords(node, 'left');
  const [rx, ry] = BSTAnimationProducer.childCoords(node, 'right');
  plot(node.leftLineTarget, from, { x: lx, y: ly });
  plot(node.rightLineTarget, from, { x: rx, y: ry });
};

/** Sets every node's `left` and `right` to the nodes in its child slots, and its x and y to its slot. */
export const relinkNodes = (nodes: readonly GraphicalBSTNode[]): void => {
  nodes.forEach((node, i) => {
    const { x, y } = treeSlot(i);
    node.x = x;
    node.y = y;
    node.left = nodes[2 * i + 1] ?? null;
    node.right = nodes[2 * i + 2] ?? null;
  });
};

/** Makes the node for `key`, its edges moved into the edges group behind every circle. */
export const makeNode = (edges: G, key: number): GraphicalBSTNode => {
  const node = GraphicalBSTNode.from(key);
  edges.add(node.leftLineTarget);
  edges.add(node.rightLineTarget);
  return node;
};

/** Makes the bar for `key` inside the bars group, still hidden. */
export const makeBar = (barsGroup: G, key: number): GraphicalSortsElement => {
  const bar = GraphicalSortsElement.from(key);
  barsGroup.add(bar.boxTarget);
  barsGroup.add(bar.numberTarget);
  return bar;
};

/** Makes the index label for `index` inside the bars group, in sorting's text style, still hidden. */
export const makeIndexLabel = (barsGroup: G, index: number): Text =>
  barsGroup
    .text(String(index))
    .attr(textAttributes)
    .attr({ x: getCx(index), y: indexLabelY });

/** Clears the canvas and draws a heap of `items` (at most 15 keys) at rest, with no animation. */
export const drawHeap = (items: readonly number[]): HeapScene => {
  if (items.length > HEAP_CAPACITY) {
    throw new RangeError(`A heap holds at most ${HEAP_CAPACITY} keys, got ${items.length}`);
  }
  for (let i = 0; i < items.length; i++) {
    if (!(i in items)) throw new RangeError(`items has a hole at index ${i}`);
  }
  const canvas = SVG(getCanvasTarget().canvas) as Svg;
  canvas.clear();
  const edges = canvas.group().attr('data-heap-edges', '');
  const nodes = items.map((key) => makeNode(edges, key));
  const barsGroup = canvas.group().attr('data-heap-bars', '');
  const bars = items.map((key) => makeBar(barsGroup, key));
  const indexLabels = items.map((_, i) => makeIndexLabel(barsGroup, i));

  relinkNodes(nodes);
  nodes.forEach((node, i) => {
    node.nodeTarget.cx(node.x).cy(node.y).attr({ opacity: 1 });
    node.textTarget.cx(node.x).cy(node.y).attr({ opacity: 1 });
    if (i > LAST_PARENT_SLOT) plotStubs(node);
    else plotSlotEdges(node, i);
    node.leftLineTarget.attr({ opacity: node.left === null ? 0 : 1 });
    node.rightLineTarget.attr({ opacity: node.right === null ? 0 : 1 });
  });
  bars.forEach((bar, i) => {
    placeBlock(items[i], i, bar);
    bar.boxTarget.attr({ opacity: 1 });
    bar.numberTarget.attr({ opacity: 1 });
  });
  indexLabels.forEach((label) => label.attr({ opacity: 1 }));

  const barsAt = barsOffset(Math.max(items.length, 1));
  placeBars(barsGroup, barsAt);
  const scene: HeapScene = { nodes, bars, indexLabels };
  groups.set(scene, { edges, bars: barsGroup, barsAt });
  return scene;
};
