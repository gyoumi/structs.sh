// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import {
  compareInsertAll,
  compareOperation,
  compareOperations,
  loadedPair,
} from '@/test/bstPageParity';
import { CLASSES, classOf, randomCases, randomInserts, randomSequences } from '@/test/bstStepCases';
import { describeOp, freshStages, type Op } from '@/test/bstStepParity';
import { stubSvgLayout } from '@/test/svgLayout';
import { openBst } from '../c/bstProgram';

// The BST page on bst.c (step 3 in docs/structs-compiler.md) against the
// hand-written BST it replaced, over random trees, runs of several operations
// on one tree, insertAll, both themes, and a tree of 99 values. Needs the
// instrumenter built first: `pnpm run instrumenter`.

stubSvgLayout();
beforeAll(async () => {
  await openBst();
});
beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  freshStages();
});
afterEach(() => setCanvasTheme());

const op = (command: string, ...args: number[]): Op => ({ command, args });

// 6 of each kind, so every one of delete's 6 classes occurs.
const CASES = randomCases(20261225, 6);

describe('GraphicalBST on bst.c, one random operation on a random tree', () => {
  it('has a case of every kind of operation, and every shape of tree each one handles differently', () => {
    const seen = new Set(CASES.map(({ data, op: o }) => classOf(data, o)));
    const missing = Object.values(CLASSES)
      .flat()
      .filter((wanted) => !seen.has(wanted));
    expect(
      missing,
      `randomCases(20261225, 6) gave these classes: ${[...seen].join('; ')}. Missing`
    ).toEqual([]);
  });

  it.each(CASES)('seed $seed: $wanted', ({ seed, data, op: random, wanted }) => {
    const label = `seed ${seed}, ${wanted}, ${describeOp(random)}`;
    const { atRest } = compareOperations(label, data, [random]);
    expect(
      atRest.visible,
      `${label}: things the page shows at rest afterwards, 2 per node and 2 per link, or the comparison saw nothing`
    ).toBe(atRest.expected);
  });
});

const RUNS: { name: string; data: number[]; ops: Op[] }[] = [
  {
    name: 'every operation in turn',
    data: [50, 30, 70, 20, 40, 60, 80],
    ops: [
      op('insert', 65),
      op('delete', 30),
      op('rotateLeft', 50),
      op('rotateRight', 70),
      op('inorderTraversal'),
      op('preorderTraversal'),
      op('postorderTraversal'),
      op('insert', 65),
      op('delete', 99),
    ],
  },
  {
    name: 'a leaf deleted and inserted again',
    data: [50, 30, 70, 20],
    ops: [op('delete', 20), op('insert', 20), op('inorderTraversal')],
  },
  {
    name: 'a rotation without an inner child, and back',
    data: [50, 30, 70, 80],
    ops: [op('rotateLeft', 70), op('rotateRight', 80), op('preorderTraversal')],
  },
  {
    name: 'a delete whose tree_join empties a left link, then an insert under it',
    data: [50, 30, 70, 60, 80, 55],
    ops: [op('delete', 50), op('insert', 58), op('postorderTraversal'), op('delete', 30)],
  },
  {
    name: 'down to an empty tree and up again',
    data: [2, 1, 3],
    ops: [
      op('delete', 2),
      op('delete', 1),
      op('delete', 3),
      op('inorderTraversal'),
      op('rotateLeft', 3),
      op('insert', 7),
      op('insert', 4),
      op('rotateRight', 7),
    ],
  },
];

describe('GraphicalBST on bst.c, several operations on one tree', () => {
  it.each(RUNS)('$name', ({ name, data, ops }) => {
    const { atRest } = compareOperations(name, data, ops);
    expect(
      atRest.visible,
      `${name}: things the page shows at rest afterwards, 2 per node and 2 per link, or the comparison saw nothing`
    ).toBe(atRest.expected);
  });

  it.each(RUNS)('$name, in the dark theme', ({ name, data, ops }) => {
    setCanvasTheme(canvasThemes.dark);
    freshStages();
    const { atRest } = compareOperations(`${name}, dark theme`, data, ops);
    expect(
      atRest.visible,
      `${name}, dark theme: things the page shows at rest afterwards, 2 per node and 2 per link, or the comparison saw nothing`
    ).toBe(atRest.expected);
  });

  it.each(randomSequences(20261226, 8, 6))(
    'seed $seed: 6 random operations',
    ({ seed, data, ops }) => {
      const { atRest } = compareOperations(`seed ${seed}`, data, ops);
      expect(
        atRest.visible,
        `seed ${seed}: things the page shows at rest afterwards, 2 per node and 2 per link, or the comparison saw nothing`
      ).toBe(atRest.expected);
    }
  );
});

const INSERT_ALL: { name: string; data: number[]; values: number[] }[] = [
  { name: 'into an empty tree', data: [], values: randomInserts(31, 10) },
  { name: 'into a loaded tree', data: [15, 8, 22, 4], values: randomInserts(32, 6) },
  { name: 'with duplicates, into an empty tree', data: [], values: [5, 3, 5, 8, 3, 1, 8] },
  {
    name: 'with duplicates of values already there',
    data: [10, 5, 15],
    values: [5, 20, 10, -3, 20],
  },
  {
    name: 'negative and 32-bit extreme keys, into an empty tree',
    data: [],
    values: [0, -2147483648, 2147483647, -1, 1, 2147483647, -2147483648],
  },
  {
    name: 'negative and 32-bit extreme keys, into a loaded tree',
    data: [0, -50, 50],
    values: [-2147483648, 2147483647, -51, 49],
  },
  { name: 'one value', data: [], values: [42] },
  { name: 'nothing', data: [3, 1], values: [] },
];

describe('GraphicalBST on bst.c, insertAll', () => {
  it.each(INSERT_ALL)('$name', ({ name, data, values }) => {
    const pair = compareInsertAll(name, data, values);
    const rest = compareOperation(`${name}, then a traversal`, pair, op('inorderTraversal'));
    expect(
      rest.visible,
      `${name}, then a traversal: things the page shows at rest afterwards, 2 per node and 2 per link, or the comparison saw nothing`
    ).toBe(rest.expected);
  });

  it.each(INSERT_ALL.slice(2, 4))('$name, in the dark theme', ({ name, data, values }) => {
    setCanvasTheme(canvasThemes.dark);
    freshStages();
    const { atRest } = compareInsertAll(`${name}, dark theme`, data, values);
    expect(
      atRest.visible,
      `${name}, dark theme: things the page shows at rest afterwards, 2 per node and 2 per link, or the comparison saw nothing`
    ).toBe(atRest.expected);
  });

  it('negative and extreme keys through every operation', () => {
    const { atRest } = compareOperations(
      'extreme keys',
      [0, -2147483648, 2147483647, -1, 1],
      [
        op('insert', -2147483647),
        op('rotateLeft', -2147483648),
        op('rotateRight', 2147483647),
        op('delete', 0),
        op('postorderTraversal'),
      ]
    );
    expect(
      atRest.visible,
      `extreme keys: things the page shows at rest afterwards, 2 per node and 2 per link, or the comparison saw nothing`
    ).toBe(atRest.expected);
  });
});

describe('GraphicalBST on bst.c, a tree of 99 values loaded in sorted order', () => {
  const SORTED = Array.from({ length: 99 }, (_, i) => i + 1);

  it('inserts, deletes and traverses like the page', () => {
    const pair = loadedPair(SORTED);
    // Sampled every second between phase boundaries, as its animations run for minutes.
    const every = { every: 1000 };
    compareOperation('99 values in sorted order', pair, op('insert', 100), every);
    compareOperation('99 values, after insert(100)', pair, op('delete', 50), every);
    compareOperation('99 values, after delete(50)', pair, op('inorderTraversal'), every);
    expect(
      pair.bst.data,
      'the tree of 1 to 99 loaded in sorted order, then insert(100) and delete(50): GraphicalBST.data'
    ).toEqual([...SORTED.filter((v) => v !== 50), 100]);
  }, 300_000);
});
