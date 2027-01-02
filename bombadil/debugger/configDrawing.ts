// What annotate.c must draw from SETTLED_LINE on (2c.3) on the new SVG.js
// canvas (`#debugger-lists-canvas` and `#debugger-trees-canvas`), and how to
// compare a DrawnGraph against it. B29 is fixed on structs-compiler, so
// Not Visualized hides that type's nodes; unset fields (`10->prev`,
// `solo->next`) draw as `??`. Pure, unit tested in Node.
import type { FieldName } from './annotatePrograms.ts';
import { stackRoleOf, type ConfigWatch, type TypeSetting } from './configWatch.ts';
import { readTrees, type DrawnGraph } from './drawingGraph.ts';
import { sameBinaryGraph, type BinaryEdge, type BinaryGraph } from './drawingNames.ts';

/** Expected drawing of annotate.c: sorted list trees plus optional binary tree graph. */
export type Expected = { listTrees: readonly string[]; treeGraph: BinaryGraph };

type Listed = Extract<ConfigWatch, { status: 'listed' }>;
type LinkField = 'struct item * next' | 'struct item * prev';

const NON_NULL_HEX = /^0x[1-9a-f][0-9a-f]*$/i;
/** Non-null heap addresses in Node Data are normalized to `@addr` so tests don't depend on allocator offsets. */
export const ADDR = '@addr';

type ItemNode = {
  id: number;
  fields: Readonly<Record<FieldName, string>>;
  links: Readonly<Record<LinkField, number | null>>;
};

/**
 * annotate.c's struct item nodes from SETTLED_LINE on:
 * - 10: id 10, weight 10.5, next -> 20, prev unset (`??`)
 * - 20: id 20, weight 20.5, next -> 30, prev -> 10
 * - 30: id 30, weight 30.5, next NULL (`0x0`), prev -> 20
 */
const ITEMS: readonly ItemNode[] = [
  {
    id: 1,
    fields: { 'int id': '10', 'double weight': '10.5', 'struct item * next': ADDR, 'struct item * prev': '??' },
    links: { 'struct item * next': 2, 'struct item * prev': null },
  },
  {
    id: 2,
    fields: { 'int id': '20', 'double weight': '20.5', 'struct item * next': ADDR, 'struct item * prev': ADDR },
    links: { 'struct item * next': 3, 'struct item * prev': 1 },
  },
  {
    id: 3,
    fields: { 'int id': '30', 'double weight': '30.5', 'struct item * next': '0x0', 'struct item * prev': ADDR },
    links: { 'struct item * next': null, 'struct item * prev': 2 },
  },
];

const SOLO: { fields: Readonly<Record<FieldName, string>> } = {
  fields: { 'int value': '4', 'struct node * next': '??' },
};

const ITEM_POINTERS: readonly { row: string; at: number }[] = [
  { row: 'struct item * list', at: 1 },
  { row: 'struct item * last', at: 3 },
];

const EMPTY_TREE: BinaryGraph = { nodes: [], edges: [] };

const isLabelled = (watch: Listed, row: string): boolean => stackRoleOf(watch, row) !== 'notVisualized';

const itemNames = (watch: Listed, id: number): string[] =>
  ITEM_POINTERS.filter((p) => p.at === id && isLabelled(watch, p.row))
    .map((p) => p.row.split(' ').at(-1) as string)
    .sort();

/** Canonical list tree string for `struct item` along `setting.next`. */
function itemListTree(setting: Extract<TypeSetting, { status: 'linkedList' }>, watch: Listed): string {
  const link = setting.next as LinkField;
  const ordered: ItemNode[] = [];
  let at: ItemNode | undefined = ITEMS.find((n) => n.links[link] === null);
  while (at && !ordered.includes(at)) {
    ordered.unshift(at);
    const id = at.id;
    at = ITEMS.find((n) => n.links[link] === id);
  }
  const writeNode = (node: ItemNode): string => {
    const names = itemNames(watch, node.id);
    const text = node.fields[setting.data];
    return names.length > 0 ? `${text}<-${names.join(',')}` : text;
  };
  return ordered.reduce<string>((acc, node) => (acc === '' ? writeNode(node) : `${writeNode(node)}(${acc})`), '');
}

/** Binary tree graph for `struct item` when configured as Binary Tree Node. */
function itemBinaryGraph(setting: Extract<TypeSetting, { status: 'binaryTree' }>, watch: Listed): BinaryGraph {
  const index = new Map(ITEMS.map((node, i) => [node.id, i]));
  const nodes = ITEMS.map((node) => ({ text: node.fields[setting.data], names: itemNames(watch, node.id) }));
  const edges: BinaryEdge[] = [];
  ITEMS.forEach((node, from) => {
    const add = (field: FieldName, side: 'left' | 'right') => {
      const targetId = node.links[field as LinkField];
      const to = targetId === null ? undefined : index.get(targetId);
      if (to !== undefined && to !== from) edges.push({ from, to, side });
    };
    add(setting.left, 'left');
    add(setting.right, 'right');
  });
  return { nodes, edges };
}

/** What annotate.c must draw from SETTLED_LINE on with these settings. */
export function expectedDrawing(watch: Listed): Expected {
  const settingOf = (name: string) => (Object.hasOwn(watch.settings, name) ? watch.settings[name] : null);
  const item = settingOf('struct item');
  const node = settingOf('struct node');
  const listTrees: string[] = [];
  let treeGraph: BinaryGraph = EMPTY_TREE;

  if (item?.status === 'linkedList') listTrees.push(itemListTree(item, watch));
  else if (item?.status === 'binaryTree') treeGraph = itemBinaryGraph(item, watch);

  if (node?.status === 'linkedList') {
    const text = SOLO.fields[node.data];
    listTrees.push(isLabelled(watch, 'struct node * solo') ? `${text}<-solo` : text);
  }
  return { listTrees: listTrees.sort(), treeGraph };
}

const normalizeLabel = (text: string): string => (NON_NULL_HEX.test(text) ? ADDR : text);

const normalizeGraph = (graph: DrawnGraph): DrawnGraph => ({
  ...graph,
  list: { ...graph.list, nodes: graph.list.nodes.map((n) => ({ ...n, text: normalizeLabel(n.text) })) },
  tree: { ...graph.tree, nodes: graph.tree.nodes.map((n) => ({ ...n, text: normalizeLabel(n.text) })) },
});

const show = (value: unknown): string => JSON.stringify(value);

/** The first difference between the expected annotate.c drawing and `graph`, or null. */
export function drawingDifference(expected: Expected, graph: DrawnGraph): string | null {
  const drawn = readTrees(normalizeGraph(graph));
  if (drawn.status === 'unsettled') return `the drawing is unsettled: ${drawn.why}`;
  const wantLists = [...expected.listTrees].sort();
  if (show(drawn.listTrees) !== show(wantLists)) {
    return `expected lists ${show(wantLists)}, drawn ${show(drawn.listTrees)}`;
  }
  if (!sameBinaryGraph(expected.treeGraph, drawn.treeGraph)) {
    return `expected tree ${show(expected.treeGraph)}, drawn ${show(drawn.treeGraph)}`;
  }
  return null;
}

/** Labels drawn for variables that are off or not shown as rows: must be empty for any program. */
export function wrongLabels(watch: ConfigWatch, rows: readonly string[], graph: DrawnGraph): string[] {
  const rowOf = (name: string) => rows.find((row) => row.trim().split(' ').at(-1) === name);
  const allNames = [...graph.list.names, ...graph.tree.names].map((n) => n.name);
  return allNames.filter((name) => {
    const row = rowOf(name);
    return row === undefined || stackRoleOf(watch, row) === 'notVisualized';
  });
}
