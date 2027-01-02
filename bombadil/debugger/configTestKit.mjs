// Helpers shared by the Configure tab unit tests (2c.3): annotatePrograms,
// configWatch, configDrawing and configChecks.
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { deepFreeze, show } from './filesWatchTestKit.mjs';
import { expectProblem, expectSameFirst } from './shellTestKit.mjs';

export { deepFreeze, expectProblem, expectSameFirst, show };

const C_TEXT_HOOKS = `
import { readFile } from 'node:fs/promises';
export async function load(url, context, next) {
  if (!url.endsWith('.c')) return next(url, context);
  const text = await readFile(new URL(url), 'utf8');
  return { format: 'module', source: 'export default ' + JSON.stringify(text) + ';', shortCircuit: true };
}`;
register(`data:text/javascript,${encodeURIComponent(C_TEXT_HOOKS)}`);

export const load = (path) => import(new URL(path, import.meta.url).href);

export const ITEM = {
  name: 'struct item',
  values: ['int id', 'double weight', 'struct item * next', 'struct item * prev'],
  nexts: ['struct item * next', 'struct item * prev'],
  tree: { values: ['int id', 'double weight'], links: ['struct item * next', 'struct item * prev'], defaultTree: false },
};
export const PAIR = { name: 'struct pair', values: [], nexts: [] };
export const NODE = { name: 'struct node', values: ['int value', 'struct node * next'], nexts: ['struct node * next'] };
export const BST_NODE = {
  name: 'struct node',
  values: ['int value', 'struct node * left', 'struct node * right'],
  nexts: ['struct node * left', 'struct node * right'],
  tree: { values: ['int value'], links: ['struct node * left', 'struct node * right'], defaultTree: true },
};
export const ANNOTATE_TYPES = deepFreeze([ITEM, PAIR, NODE]);

export const listNode = (data, next) => ({ status: 'linkedList', data, next });
export const treeNode = (data, left, right) => ({ status: 'binaryTree', data, left, right });
export const NOT_VISUALIZED = { status: 'notVisualized' };
export const IMPOSSIBLE = { status: 'impossible', role: 'linkedList' };
export const IMPOSSIBLE_TREE = { status: 'impossible', role: 'binaryTree' };

export const DEFAULTS = {
  'struct item': listNode('int id', 'struct item * next'),
  'struct pair': NOT_VISUALIZED,
  'struct node': listNode('int value', 'struct node * next'),
};
export const settingsWith = (changes) => ({ ...DEFAULTS, ...changes });

export const view = ({ tab = 'configure', typesOpen = true, stackOpen = true } = {}) => ({ tab, typesOpen, stackOpen });
export const empty = (shownView = view()) => ({ status: 'empty', view: shownView });
export const listed = ({ shownView = view(), types = ANNOTATE_TYPES, settings = DEFAULTS, stack = {}, latest = 0 } = {}) =>
  ({ status: 'listed', view: shownView, types, settings, stack, latest });

export const ANNOTATE_ROWS = ['int count', 'struct pair p', 'struct item * list', 'struct item * last', 'struct node * solo', 'int * num'];

export const COMPILED = { type: 'compiled' };
export const stepArrived = (latest, types = ANNOTATE_TYPES) => ({ type: 'stepArrived', latest, types });
export const typeRole = (name, role) => ({ type: 'typeRoleChosen', name, role });
export const fieldChosen = (name, field, choice) => ({ type: 'fieldChosen', name, field, choice });
export const stackRole = (row, role) => ({ type: 'stackRoleChosen', row, role });
export const toggled = (section) => ({ type: 'sectionToggled', section });
export const tabSelected = (tab) => ({ type: 'tabSelected', tab });

const NODE_GAP = 204;
const NODE_RADIUS = 52;
const ARROW_END_RADIUS = 67;

const straightArrow = (a, b) => {
  const p0 = { x: a.x + NODE_RADIUS, y: a.y };
  const p3 = { x: b.x - ARROW_END_RADIUS, y: b.y };
  const p1 = { x: p0.x + (p3.x - p0.x) / 3, y: p0.y };
  const p2 = { x: p0.x + (2 * (p3.x - p0.x)) / 3, y: p0.y };
  return { x1: p0.x, y1: p0.y, x2: p3.x, y2: p3.y, arrowhead: true, curve: [p0, p1, p2, p3] };
};

/** A settled SVG.js list row at height `y`: each entry is [text, ...names], spaced 204 canvas units apart. */
export const band = (y, ...entries) => {
  const nodes = entries.map(([text], index) => ({ text, x: 200 + NODE_GAP * index, y, textWidth: 23 * text.length + 10 }));
  const arrows = nodes.slice(1).map((to, i) => straightArrow(nodes[i], to));
  const markers = [];
  const names = [];
  entries.forEach(([, ...ptrNames], index) => {
    if (ptrNames.length === 0) return;
    const node = nodes[index];
    markers.push({ x: node.x, y: node.y + 54 });
    ptrNames.forEach((name, k) => names.push({ name, x: node.x, y: node.y + 148 + 40 * k, width: name.length * 20 }));
  });
  return { nodes, arrows, markers, names };
};

/** Builds a DrawnGraph from list bands (and optional tree layer). */
export const drawing = (bands, tree = { nodes: [], lines: [], names: [] }, faded = []) => ({
  list: {
    nodes: bands.flatMap((b) => b.nodes),
    arrows: bands.flatMap((b) => b.arrows),
    markers: bands.flatMap((b) => b.markers),
    names: bands.flatMap((b) => b.names),
  },
  tree,
  faded,
});

export const DEFAULT_DRAWING = deepFreeze(drawing([
  band(50, ['10', 'list'], ['20'], ['30', 'last']),
  band(330, ['4', 'solo']),
]));

export const DEFAULT_EXPECTED = deepFreeze({
  listTrees: ['30<-last(20(10<-list))', '4<-solo'],
  treeGraph: { nodes: [], edges: [] },
});

const plain = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const call = (name, args) => `${name}(${args.map(show).join(', ')})`;

export const expectCall = (name, fn, args, expected, why) => {
  const frozen = args.map(deepFreeze);
  const actual = fn(...frozen);
  assert.deepEqual(plain(actual), plain(expected), `${call(name, frozen)} should be ${show(expected)} because ${why}; got ${show(actual)}`);
  return actual;
};
