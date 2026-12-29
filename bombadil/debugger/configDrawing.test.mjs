// configDrawing.ts: what annotate.c must draw from SETTLED_LINE on on the new
// SVG.js canvas (`#debugger-lists-canvas` and `#debugger-trees-canvas`).
// Unset fields (`10->prev`, `solo->next`) draw as `??`, non-null pointer
// addresses normalize to `@addr`, and Not Visualized hides that type's nodes.
import { describe, it } from 'node:test';
import {
  ANNOTATE_ROWS, band, DEFAULT_DRAWING, DEFAULT_EXPECTED, drawing, expectCall, expectProblem,
  IMPOSSIBLE, listed, listNode, load, NOT_VISUALIZED, settingsWith, treeNode,
} from './configTestKit.mjs';
import { dn, treeLineBetween } from './drawingLayoutKit.mjs';

const { ADDR, drawingDifference, expectedDrawing, wrongLabels } = await load('./configDrawing.ts');

const expected = (watch, value, why) => expectCall('expectedDrawing', expectedDrawing, [watch], value, why);
const same = (exp, shown, why) => expectCall('drawingDifference', drawingDifference, [exp, shown], null, why);
const differs = (exp, shown, parts, why) => expectProblem('drawingDifference', drawingDifference, [exp, shown], parts, why);

const EMPTY_TREE = { nodes: [], edges: [] };
const NV = 'notVisualized';
const LB = 'labelled';

const withLists = (itemData, itemNext, nodeData, stack = {}) => listed({
  settings: settingsWith({ 'struct item': listNode(itemData, `struct item * ${itemNext}`), 'struct node': listNode(nodeData, 'struct node * next') }),
  stack, latest: 29,
});

describe('expectedDrawing: annotate.c Node Data, Next Node, and unset ??', () => {
  it('default settings produce item list and solo node', () => {
    expected(listed({ latest: 29 }), DEFAULT_EXPECTED, '10 -> 20 -> 30 with list/last, and 4 with solo');
  });

  it('covers id, weight, next (0x0 + @addr), prev (?? + @addr), and solo->next (??)', () => {
    const cases = [
      ['int id', 'prev', 'int value', ['10<-list(20(30<-last))', '4<-solo']],
      ['double weight', 'next', 'int value', ['30.5<-last(20.5(10.5<-list))', '4<-solo']],
      ['struct item * next', 'next', 'struct node * next', [`0x0<-last(${ADDR}(${ADDR}<-list))`, '??<-solo']],
      ['struct item * prev', 'next', 'struct node * next', [`${ADDR}<-last(${ADDR}(??<-list))`, '??<-solo']],
    ];
    for (const [itemData, itemNext, nodeData, listTrees] of cases) {
      expected(withLists(itemData, itemNext, nodeData), { listTrees: [...listTrees].sort(), treeGraph: EMPTY_TREE }, `${itemData} / ${itemNext} / ${nodeData}`);
    }
  });

  it('Not Visualized hides that type (B29 fixed), and Binary Tree Node draws struct item in tree layer', () => {
    expected(listed({ settings: settingsWith({ 'struct item': NOT_VISUALIZED }) }), { listTrees: ['4<-solo'], treeGraph: EMPTY_TREE }, 'item hidden');
    expected(listed({ settings: settingsWith({ 'struct node': NOT_VISUALIZED }) }), { listTrees: ['30<-last(20(10<-list))'], treeGraph: EMPTY_TREE }, 'node hidden');
    expected(listed({ settings: settingsWith({ 'struct item': NOT_VISUALIZED, 'struct node': NOT_VISUALIZED }) }), { listTrees: [], treeGraph: EMPTY_TREE }, 'both hidden');
    expected(listed({ settings: settingsWith({ 'struct pair': IMPOSSIBLE }) }), DEFAULT_EXPECTED, 'impossible pair changes nothing');

    const asTree = listed({ settings: settingsWith({ 'struct item': treeNode('int id', 'struct item * next', 'struct item * prev') }) });
    expected(asTree, {
      listTrees: ['4<-solo'],
      treeGraph: {
        nodes: [{ text: '10', names: ['list'] }, { text: '20', names: [] }, { text: '30', names: ['last'] }],
        edges: [
          { from: 0, to: 1, side: 'left' },
          { from: 1, to: 2, side: 'left' },
          { from: 1, to: 0, side: 'right' },
          { from: 2, to: 1, side: 'right' },
        ],
      },
    }, 'struct item configured as Binary Tree Node');
  });

  it('stack pointer toggles remove labels without removing nodes', () => {
    expected(withLists('int id', 'next', 'int value', { list: NV, solo: NV }), {
      listTrees: ['30<-last(20(10))', '4'],
      treeGraph: EMPTY_TREE,
    }, 'list and solo off');
  });
});

describe('drawingDifference: SVG.js list and tree verification', () => {
  it('matches settled list drawings and normalizes non-null hex addresses', () => {
    same(DEFAULT_EXPECTED, DEFAULT_DRAWING, 'default annotate.c drawing');
    const ptrExpected = { listTrees: [`0x0<-last(${ADDR}(${ADDR}<-list))`, '??<-solo'], treeGraph: EMPTY_TREE };
    const ptrDrawing = drawing([
      band(50, ['0x102b0', 'list'], ['0x10290'], ['0x0', 'last']),
      band(330, ['??', 'solo']),
    ]);
    same(ptrExpected, ptrDrawing, 'any non-null hex address matches @addr while 0x0 and ?? match literally');
  });

  it('reports missing/swapped nodes, missing labels, faded shapes, and tree mismatches', () => {
    differs(DEFAULT_EXPECTED, drawing([band(50, ['10', 'list'], ['30', 'last']), band(330, ['4', 'solo'])]), ['20'], '20 missing');
    differs(DEFAULT_EXPECTED, drawing([band(50, ['10', 'list'], ['20'], ['30']), band(330, ['4', 'solo'])]), ['30<-last'], 'last label missing');
    differs(DEFAULT_EXPECTED, drawing([band(50, ['10', 'list'], ['20'], ['30', 'last']), band(330, ['4', 'solo'])], undefined, ['list node 20']), ['unsettled'], 'faded node');

    const n10 = dn('10', 300, 100);
    const n20 = dn('20', 200, 260);
    const n30 = dn('30', 100, 420);
    const treeDrawing = drawing(
      [band(330, ['4', 'solo'])],
      {
        nodes: [n10, n20, n30],
        lines: [treeLineBetween(n10, n20), treeLineBetween(n20, n30), treeLineBetween(n20, n10), treeLineBetween(n30, n20)],
        names: [{ name: 'list', x: 300, y: 32, width: 60 }, { name: 'last', x: 100, y: 352, width: 60 }],
      },
    );
    const asTree = expectedDrawing(listed({ settings: settingsWith({ 'struct item': treeNode('int id', 'struct item * next', 'struct item * prev') }) }));
    same(asTree, treeDrawing, 'struct item drawn in tree layer alongside solo in list layer');
  });
});

describe('wrongLabels', () => {
  const wrong = (watch, rows, shown, value, why) => expectCall('wrongLabels', wrongLabels, [watch, rows, shown], value, why);
  it('flags off or unlisted pointer names across both layers', () => {
    wrong(listed(), ANNOTATE_ROWS, DEFAULT_DRAWING, [], 'all pointers on');
    wrong(listed({ stack: { list: NV, solo: NV } }), ANNOTATE_ROWS, DEFAULT_DRAWING, ['list', 'solo'], 'list and solo off');
    wrong(listed({ stack: { count: LB } }), ANNOTATE_ROWS, drawing([band(50, ['10', 'ghost'])]), ['ghost'], 'unknown variable name');
    const treeOnly = drawing([], { nodes: [dn('10', 300, 100)], lines: [], names: [{ name: 'list', x: 300, y: 32, width: 60 }] });
    wrong(listed({ stack: { list: NV } }), ANNOTATE_ROWS, treeOnly, ['list'], 'off name in tree layer');
  });
});
