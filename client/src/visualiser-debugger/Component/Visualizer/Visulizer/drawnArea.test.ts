// @vitest-environment jsdom
import '@/test/setup';
import { describe, expect, it } from 'vitest';
import { drawnArea, type DrawnArea } from './drawnArea';
import {
  around,
  drawnParts,
  furthest,
  laidOut,
  type MadeTreeNode,
  setUpLayers,
  showBounds,
  showParts,
  type Step,
} from './__tests__/drawnParts';

// drawnArea against what the page draws: each step is laid out by drawTrees and
// drawLists and drawn by the two layers' own classes, and `bounds` must hold
// every circle, name and list arrow read back from the SVG with a little left
// free around them. `reaches` says which part is furthest out on each side, so
// a case that stops trying what it's named for fails.

/** The most canvas units left free on a side: about half a node, which is 104 across. */
const MOST_FREE = 30;

setUpLayers();

/** A list along `values`, nodes at 0x1000, 0x1010, ..., the last pointing at `end`. */
const chain = (values: number[], end = '0x0', from = 0x1000) =>
  values.map((value, i) => ({
    at: `0x${(from + 16 * i).toString(16)}`,
    value,
    next: i === values.length - 1 ? end : `0x${(from + 16 * (i + 1)).toString(16)}`,
  }));

const letters = (count: number) =>
  Array.from({ length: count }, (_, i) => String.fromCharCode(97 + i));

const naturals = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

/** 50 over 30 and 70. */
const TREE: MadeTreeNode[] = [
  { at: '0x2000', key: 50, left: '0x2010', right: '0x2020' },
  { at: '0x2010', key: 30 },
  { at: '0x2020', key: 70 },
];

type Case = { name: string; step: Step; reaches: Partial<ReturnType<typeof furthest>> };

const CASES: Case[] = [
  {
    name: 'one list node with no names',
    step: { lists: chain([5]) },
    reaches: { left: 'node 5', right: 'node 5', top: 'node 5', bottom: 'node 5' },
  },
  {
    name: 'nine list nodes, "list" on the first',
    step: { lists: chain(naturals(9)), names: [['list', '0x1000']] },
    reaches: { left: 'node 1', right: 'node 9', bottom: 'name list' },
  },
  {
    name: 'ten names on one list node',
    step: { lists: chain([5]), names: letters(10).map((name) => [name, '0x1000']) },
    reaches: { bottom: 'name j' },
  },
  {
    name: 'a 40-letter name on the last of three list nodes',
    step: { lists: chain([1, 2, 3]), names: [['x'.repeat(40), '0x1020']] },
    reaches: { left: `name ${'x'.repeat(40)}`, right: `name ${'x'.repeat(40)}` },
  },
  {
    name: 'long names on neighbours, the second pushed down by the first',
    step: {
      lists: chain([1, 2]),
      names: [
        ['firstpointer', '0x1000'],
        ['secondpointer', '0x1010'],
      ],
    },
    reaches: {
      left: 'name firstpointer',
      right: 'name secondpointer',
      bottom: 'name secondpointer',
    },
  },
  {
    name: 'a circle of three, its arrow back over it',
    step: { lists: chain([1, 2, 3], '0x1000') },
    reaches: { top: 'arrow 3->1' },
  },
  {
    name: 'a circle of fourteen, its arrow back higher still',
    step: { lists: chain(naturals(14), '0x1000') },
    reaches: { top: 'arrow 14->1' },
  },
  {
    name: 'a list node pointing at itself',
    step: { lists: chain([8], '0x1000') },
    reaches: { top: 'arrow 8->8' },
  },
  {
    name: 'a row of one joining a longer row from below',
    step: { lists: [...chain([1, 2, 3, 4]), ...chain([20], '0x1020', 0x3000)] },
    reaches: { top: 'node 1', bottom: 'node 20' },
  },
  {
    name: 'a wide name moved right by the arrow joining at its node',
    step: {
      lists: [...chain([1, 2, 9]), ...chain([20], '0x1020', 0x3000)],
      names: [['verylonghead', '0x1020']],
    },
    reaches: { right: 'name verylonghead' },
  },
  {
    name: 'tree names above their nodes, the long ones shifted off the edges to them',
    step: {
      trees: TREE,
      names: [
        ['root', '0x2000'],
        ['current_node', '0x2010'],
        ['parent_of_new', '0x2010'],
        ['p', '0x2010'],
        ['rightmost_pointer', '0x2020'],
      ],
    },
    reaches: {
      left: 'name parent_of_new',
      right: 'name rightmost_pointer',
      top: 'name root',
      bottom: 'node 30',
    },
  },
  {
    name: 'ten names on the root of a tree',
    step: { trees: TREE, names: letters(10).map((name) => [name, '0x2000']) },
    reaches: { top: 'name a', bottom: 'node 30' },
  },
  {
    name: 'a tree above a list, both with names',
    step: {
      trees: TREE,
      lists: chain([1, 2, 3, 4]),
      names: [
        ['root', '0x2000'],
        ['list', '0x1000'],
      ],
    },
    reaches: { left: 'node 30', right: 'node 4', top: 'name root', bottom: 'name list' },
  },
];

/** The step drawn, and its area; fails if there is none. */
const measured = (step: Step) => {
  const layout = laidOut(step);
  const parts = drawnParts(layout);
  const area = drawnArea(layout);
  if (area === null) throw new Error(`drawnArea gave null though it draws ${showParts(parts)}`);
  return { parts, area };
};

const describeArea = ({ centre, bounds }: DrawnArea) =>
  `centre (${centre.x}, ${centre.y}), bounds ${showBounds(bounds)}`;

describe('drawnArea: the bounds', () => {
  it.each(CASES)('hold all of $name, closely', ({ name, step, reaches }) => {
    const { parts, area } = measured(step);
    const context = `${name}, drawn as ${showParts(parts)}`;
    expect(furthest(parts), `${context}: the parts furthest out on each side`).toMatchObject(
      reaches
    );
    const { bounds } = area;
    const whole = around(parts);
    const free = {
      left: whole.left - bounds.left,
      right: bounds.right - whole.right,
      top: whole.top - bounds.top,
      bottom: bounds.bottom - whole.bottom,
    };
    const wrong = Object.entries(free).filter(([, units]) => units <= 0 || units > MOST_FREE);
    expect(
      wrong,
      `${context}, in all ${showBounds(whole)}: the bounds ${showBounds(bounds)} should leave more than 0 and at most ${MOST_FREE} units free on every side; sides that don't, with what they leave`
    ).toEqual([]);
  });
});

describe('drawnArea: a very long list', () => {
  it('holds all of 1,500 nodes in a row, from the name on the first to the one on the last', () => {
    const last = `0x${(0x1000 + 16 * 1499).toString(16)}`;
    const layout = laidOut({
      lists: chain(naturals(1500)),
      names: [
        ['list', '0x1000'],
        ['tail', last],
      ],
    });
    // Too many shapes to draw in jsdom, so by hand: nodes 102 apart from (100, 25) and names on
    // baseline 99, in a layer at scale 2. A circle reaches 26 from its middle, a letter 14 up and 4 down.
    const whole = { left: 148, right: 200 + 204 * 1499 + 52, top: -2, bottom: 206 };
    const area = drawnArea(layout)!;
    const { bounds, centre } = area;
    const free = [
      whole.left - bounds.left,
      bounds.right - whole.right,
      whole.top - bounds.top,
      bounds.bottom - whole.bottom,
    ];
    expect(
      free.filter((units) => units <= 0 || units > MOST_FREE),
      `1,500 list nodes in a row take up ${showBounds(whole)}: the bounds should leave more than 0 and at most ${MOST_FREE} units free on every side, but leave ${free.join(', ')} (left, right, top, bottom); seen ${describeArea(area)}`
    ).toEqual([]);
    expect(
      centre,
      '1,500 list nodes from x 200 to 305996 in the canvas: the centre should be halfway'
    ).toEqual({ x: 153098, y: 50 });
  });
});

describe('drawnArea: the centre', () => {
  it.each(CASES)("is the middle of the nodes' bounding box for $name", ({ name, step }) => {
    const { parts, area } = measured(step);
    const nodes = around(parts.filter(({ what }) => what.startsWith('node ')));
    expect(
      area.centre,
      `${name}, its nodes in ${showBounds(nodes)}: names and arrows shouldn't move the centre; seen ${describeArea(area)}`
    ).toEqual({
      x: expect.closeTo((nodes.left + nodes.right) / 2, 6),
      y: expect.closeTo((nodes.top + nodes.bottom) / 2, 6),
    });
  });

  it('is twice the layer spot of a lone node', () => {
    const { area } = measured({ lists: chain([5]) });
    expect(
      area.centre,
      `one list node at (100, 25) in a layer at scale 2; seen ${describeArea(area)}`
    ).toEqual({ x: 200, y: 50 });
  });
});

describe('drawnArea: nothing drawn', () => {
  it.each([
    ['no struct is a tree or a list', {}],
    ['a tree and a list struct, but nothing on the heap', laidOut({})],
    ['trees only, with no nodes', { trees: { nodes: [], edges: [], names: [] } }],
    ['lists only, with no nodes', { lists: { nodes: [], arrows: [], names: [] } }],
  ])('is null when %s', (when, layout) => {
    expect(drawnArea(layout), `${when}: ${JSON.stringify(layout)}`).toBeNull();
  });
});
