// Checks the new SVG.js debugger drawing (`#debugger-lists-canvas` and
// `#debugger-trees-canvas`) against the heap at a line. Supports both Linked
// List mode (canonical tree/circle strings, NODE_GAP 204, cubic Bezier arrows,
// pointer markers) and Binary Tree mode (exact labeled directed-multigraph
// matching with left/right child side verification). Pure, unit tested in Node.
import type { Heap } from './drawingHeap.ts';
import {
  describeBinary, hasMarkerUnder, isBackListArrow, isJoiningListArrow, isStraightListArrow,
  listNameOwnerIndex, NEAR, near, sameBinaryGraph, treeLineMatches, treeNameOwnerIndex,
  type BinaryEdge, type BinaryGraph, type DrawnListArrow, type DrawnTreeLine, type Point, type PositionedName,
} from './drawingNames.ts';
import type { PointerField } from './drawingProgram.ts';
import type { DrawnAreaInput } from './viewHome.ts';

export type { DrawnListArrow, DrawnTreeLine };
export type DrawnNode = { text: string; x: number; y: number; textWidth: number };
export type DrawnGraph = {
  list: { nodes: readonly DrawnNode[]; arrows: readonly DrawnListArrow[]; markers: readonly Point[]; names: readonly PositionedName[] };
  tree: { nodes: readonly DrawnNode[]; lines: readonly DrawnTreeLine[]; names: readonly PositionedName[] };
  faded: readonly string[];
};

export type NodeConfig =
  | { role: 'linkedList'; next: PointerField }
  | { role: 'binaryTree'; left: PointerField; right: PointerField };

export type ExpectedDrawing =
  | { mode: 'empty' }
  | { mode: 'list'; trees: readonly string[] }
  | { mode: 'tree'; graph: BinaryGraph };

export type Drawn =
  | { status: 'settled'; listTrees: readonly string[]; treeGraph: BinaryGraph }
  | { status: 'unsettled'; why: string };

const CIRCLE_WIDTH = 100;

type ListTree = { text: string; names: readonly string[]; from: readonly number[] };

const finite = (...values: number[]): boolean => values.every(Number.isFinite);
const show = (value: unknown): string => JSON.stringify(value);
const labelOfValue = (value: number | null): string => (value === null ? '??' : String(value));

function circleOf(next: readonly (number | null)[], start: number): number[] | null {
  const circle = [start];
  for (let at = next[start]; at !== null && circle.length <= next.length; at = next[at]) {
    if (at === start) return circle;
    circle.push(at);
  }
  return null;
}

function treesOf(nodes: readonly ListTree[], next: readonly (number | null)[]): string[] {
  const circles = nodes.map((_, i) => circleOf(next, i));
  const write = (i: number): string => {
    const { text, names, from } = nodes[i];
    const named = names.length > 0 ? `${text}<-${[...names].sort().join(',')}` : text;
    const before = from.filter((j) => circles[j] === null);
    return before.length > 0 ? `${named}(${before.map(write).sort().join(' ')})` : named;
  };
  return nodes.flatMap((_, i) => {
    if (next[i] === null) return [write(i)];
    const circle = circles[i];
    if (circle === null || Math.min(...circle) !== i) return [];
    const parts = circle.map(write);
    const turns = parts.map((_part, k) => `[${[...parts.slice(k), ...parts.slice(0, k)].join(' ')}]`);
    return [turns.sort()[0]];
  }).sort();
}

const pointingAt = (next: readonly (number | null)[], i: number): number[] =>
  next.flatMap((to, from) => (to === i ? [from] : []));

/** Expected canonical list strings for `heap` along `field`. Unset (`null`) values draw as `??`. */
export function expectedTrees(heap: Heap, field: PointerField): string[] {
  const index = new Map(heap.nodes.map((node, i) => [node.id, i]));
  const next = heap.nodes.map((node) => index.get(node.links[field] ?? -1) ?? null);
  const nodes = heap.nodes.map((node, i): ListTree => ({
    text: labelOfValue(node.value),
    names: heap.pointers.filter((p) => p.at === node.id).map((p) => p.name),
    from: pointingAt(next, i),
  }));
  return treesOf(nodes, next);
}

/** Expected binary tree graph for `heap` along `left` and `right` (self-loops omitted, matching GraphicalForest). */
export function expectedBinaryGraph(heap: Heap, left: PointerField, right: PointerField): BinaryGraph {
  const index = new Map(heap.nodes.map((node, i) => [node.id, i]));
  const nodes = heap.nodes.map((node) => ({
    text: labelOfValue(node.value),
    names: heap.pointers.filter((p) => p.at === node.id).map((p) => p.name).sort(),
  }));
  const edges: BinaryEdge[] = [];
  heap.nodes.forEach((node, from) => {
    const add = (field: PointerField, side: 'left' | 'right') => {
      const to = index.get(node.links[field] ?? -1);
      if (to !== undefined && to !== from) edges.push({ from, to, side });
    };
    add(left, 'left');
    add(right, 'right');
  });
  return { nodes, edges };
}

/** Expected drawing for `heap` under `config`. */
export function expectedDrawingFor(heap: Heap, config: NodeConfig): ExpectedDrawing {
  if (heap.nodes.length === 0) return { mode: 'empty' };
  switch (config.role) {
    case 'linkedList':
      return { mode: 'list', trees: expectedTrees(heap, config.next) };
    case 'binaryTree':
      return { mode: 'tree', graph: expectedBinaryGraph(heap, config.left, config.right) };
    default:
      return config satisfies never;
  }
}

function readListLayer(list: DrawnGraph['list']): { trees: string[] } | { why: string } {
  const { nodes, arrows, markers, names } = list;
  const same = nodes.findIndex((a, i) => nodes.some((b, j) => j > i && near(a.x, b.x) && near(a.y, b.y)));
  if (same >= 0) return { why: `list node ${nodes[same].text} lies on another node` };
  const next: (number | null)[] = nodes.map(() => null);
  const back = new Set<number>();
  for (const arrow of arrows) {
    if (!arrow.arrowhead) return { why: `list arrow (${arrow.x1}, ${arrow.y1}) has no arrowhead` };
    const pairs = nodes.flatMap((a, i) =>
      nodes.flatMap((b, j) =>
        (i !== j && (isStraightListArrow(arrow, a, b) || isJoiningListArrow(arrow, a, b))) || isBackListArrow(arrow, a, b)
          ? [[i, j] as const]
          : [],
      ),
    );
    if (pairs.length !== 1) return { why: `list arrow (${arrow.x1}, ${arrow.y1})->(${arrow.x2}, ${arrow.y2}) does not match one pair of nodes` };
    const [from, to] = pairs[0];
    if (isBackListArrow(arrow, nodes[from], nodes[to])) back.add(from);
    if (next[from] !== null) return { why: `list node ${nodes[from].text} has two outgoing arrows` };
    next[from] = to;
  }
  for (const from of back) {
    const circle = circleOf(next, from);
    if (circle === null) return { why: `the back arrow from list node ${nodes[from].text} closes no circle` };
    if (circle.filter((i) => back.has(i)).length > 1) return { why: `the circle of list node ${nodes[from].text} has two back arrows` };
  }
  const byNode: string[][] = nodes.map(() => []);
  for (const name of names) {
    const owner = listNameOwnerIndex(nodes, markers, names, name);
    if (owner < 0) return { why: `list name ${name.name} at (${name.x}, ${name.y}) belongs to no node` };
    if (!hasMarkerUnder(nodes[owner], markers)) return { why: `list node ${nodes[owner].text} has name ${name.name} without a pointer marker` };
    byNode[owner].push(name.name);
  }
  for (const marker of markers) {
    const owned = nodes.some((node, i) => byNode[i].length > 0 && hasMarkerUnder(node, [marker]));
    if (!owned) return { why: `list pointer marker at (${marker.x}, ${marker.y}) belongs to no named node` };
  }
  const trees = nodes.map((node, i): ListTree => ({ text: node.text, names: byNode[i], from: pointingAt(next, i) }));
  return { trees: treesOf(trees, next) };
}

function readTreeLayer(tree: DrawnGraph['tree']): { graph: BinaryGraph } | { why: string } {
  const { nodes, lines, names } = tree;
  const same = nodes.findIndex((a, i) => nodes.some((b, j) => j > i && near(a.x, b.x) && near(a.y, b.y)));
  if (same >= 0) return { why: `tree node ${nodes[same].text} lies on another node` };
  const edges: BinaryEdge[] = [];
  const rawEdges: [number, number][] = [];
  const outCount = new Array<number>(nodes.length).fill(0);
  for (const line of lines) {
    if (Math.hypot(line.x2 - line.x1, line.y2 - line.y1) < 1) continue;
    if (!line.arrowhead) return { why: `tree edge (${line.x1}, ${line.y1}) has no arrowhead` };
    const pairs = nodes.flatMap((a, i) =>
      nodes.flatMap((b, j) => (i !== j && treeLineMatches(line, a, b) ? [[i, j] as const] : [])),
    );
    if (pairs.length !== 1) return { why: `tree edge (${line.x1}, ${line.y1})->(${line.x2}, ${line.y2}) does not run between two nodes` };
    const [from, to] = pairs[0];
    outCount[from] += 1;
    if (outCount[from] > 2) return { why: `tree node ${nodes[from].text} has more than two outgoing edges` };
    const down = nodes[to].y > nodes[from].y + NEAR;
    const side = !down || Math.abs(nodes[to].x - nodes[from].x) < 1 ? null : nodes[to].x < nodes[from].x ? 'left' : 'right';
    edges.push({ from, to, side });
    rawEdges.push([from, to]);
  }
  const byNode: string[][] = nodes.map(() => []);
  for (const name of names) {
    const owner = treeNameOwnerIndex(nodes, rawEdges, names, name);
    if (owner < 0) return { why: `tree name ${name.name} at (${name.x}, ${name.y}) belongs to no node` };
    byNode[owner].push(name.name);
  }
  return { graph: { nodes: nodes.map((node, i) => ({ text: node.text, names: [...byNode[i]].sort() })), edges } };
}

/** Validates both layers and returns the settled drawing, or why it is unsettled. */
export function readTrees(graph: DrawnGraph): Drawn {
  const { list, tree, faded } = graph;
  const numbers = [
    ...list.nodes.flatMap((n) => [n.x, n.y]),
    ...list.arrows.flatMap((a) => [a.x1, a.y1, a.x2, a.y2, ...a.curve.flatMap((p) => [p.x, p.y])]),
    ...list.markers.flatMap((m) => [m.x, m.y]),
    ...list.names.flatMap((n) => [n.x, n.y, n.width]),
    ...tree.nodes.flatMap((n) => [n.x, n.y]),
    ...tree.lines.flatMap((l) => [l.x1, l.y1, l.x2, l.y2]),
    ...tree.names.flatMap((n) => [n.x, n.y, n.width]),
  ];
  if (!finite(...numbers)) return { status: 'unsettled', why: 'a coordinate is not finite' };
  if (faded.length > 0) return { status: 'unsettled', why: `${faded[0]} is not fully visible` };
  const parsedList = readListLayer(list);
  if ('why' in parsedList) return { status: 'unsettled', why: parsedList.why };
  const parsedTree = readTreeLayer(tree);
  if ('why' in parsedTree) return { status: 'unsettled', why: parsedTree.why };
  return { status: 'settled', listTrees: parsedList.trees, treeGraph: parsedTree.graph };
}

/** Null when the drawing has settled into `expected`; else what differed or why it is unsettled. */
export function treesDifference(expected: ExpectedDrawing, graph: DrawnGraph): string | null {
  const drawn = readTrees(graph);
  if (drawn.status === 'unsettled') return `expected ${show(expected)}, the drawing is unsettled: ${drawn.why}`;
  switch (expected.mode) {
    case 'empty':
      if (drawn.listTrees.length === 0 && drawn.treeGraph.nodes.length === 0) return null;
      return `expected empty drawing, drawn list ${show(drawn.listTrees)} and tree ${describeBinary(drawn.treeGraph)}`;
    case 'list': {
      if (drawn.treeGraph.nodes.length > 0) return `expected list ${show(expected.trees)}, also drew tree ${describeBinary(drawn.treeGraph)}`;
      const sorted = [...expected.trees].sort();
      return show(sorted) === show(drawn.listTrees) ? null : `expected ${show(sorted)}, drawn ${show(drawn.listTrees)}`;
    }
    case 'tree':
      if (drawn.listTrees.length > 0) return `expected tree ${describeBinary(expected.graph)}, also drew list ${show(drawn.listTrees)}`;
      return sameBinaryGraph(expected.graph, drawn.treeGraph)
        ? null
        : `expected tree ${describeBinary(expected.graph)}, drawn tree ${describeBinary(drawn.treeGraph)}`;
    default:
      return expected satisfies never;
  }
}

/** Pairs of nodes drawn less than a circle's width (100) apart, across both layers. */
export function overlaps(graph: DrawnGraph): string[] {
  const nodes = [...graph.list.nodes, ...graph.tree.nodes];
  return nodes.flatMap((a, i) =>
    nodes.slice(i + 1).flatMap((b) => {
      const apart = Math.hypot(a.x - b.x, a.y - b.y);
      return apart < CIRCLE_WIDTH ? [`${a.text} and ${b.text} are ${Math.round(apart)} apart`] : [];
    }),
  );
}

/** Texts wider than the circle (100), whose ends are cut off. */
export function cutValues(graph: DrawnGraph): string[] {
  return [...graph.list.nodes, ...graph.tree.nodes]
    .filter((node) => node.textWidth > CIRCLE_WIDTH)
    .map((node) => node.text);
}

/** Extracts the shapes `viewHome.ts` needs to compute the locked home view. */
export function drawnAreaOf(graph: DrawnGraph): DrawnAreaInput {
  return {
    nodes: [...graph.list.nodes, ...graph.tree.nodes].map(({ x, y }) => ({ x, y })),
    names: [...graph.list.names, ...graph.tree.names].map(({ name, x, y }) => ({ name, x, y })),
    curves: graph.list.arrows.map((arrow) => arrow.curve),
  };
}
