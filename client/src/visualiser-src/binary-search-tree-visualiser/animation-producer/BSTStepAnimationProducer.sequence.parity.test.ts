// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { randomInserts, randomSequences } from '@/test/bstStepCases';
import { COMPARISON_TIMEOUT, describeOp, type Op } from '@/test/bstStepParity';
import { compareInsertAll, compareOperations, hiddenThenShown } from '@/test/bstStepRuns';
import { stubSvgLayout } from '@/test/svgLayout';
import bst from '../c/bst.c?session';

// The compiled BST page against today's over several operations on one tree,
// each with a new producer, and for insertAll, one producer whose play() is
// called once per value. Needs the instrumenter built first:
// `pnpm run instrumenter`.

stubSvgLayout();
vi.setConfig({ testTimeout: COMPARISON_TIMEOUT });
beforeEach(() => setCanvasTheme(canvasThemes.light));
afterEach(() => setCanvasTheme());

const op = (command: string, ...args: number[]): Op => ({ command, args });

const REUSED_EDGES: { name: string; data: number[]; ops: Op[] }[] = [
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
];

describe('BSTStepAnimationProducer plays several operations on one tree like the page', () => {
  it.each(REUSED_EDGES)('$name', async ({ name, data, ops }) => {
    const { edgesAfter, visibleAtRest, expectedAtRest } = await compareOperations(
      name,
      bst,
      data,
      ops
    );
    expect(
      visibleAtRest,
      `${name}: things the page shows at rest before and after each operation, 2 per node and 2 per link, or the comparison saw nothing`
    ).toEqual(expectedAtRest);
    expect(
      hiddenThenShown(edgesAfter),
      `${name}: ${ops.map(describeOp).join(', ')} on [${data}] should, on the page, hide an edge in one operation and show it again in a later one, or this case doesn't check that the compiled producer does too`
    ).not.toEqual([]);
  });

  it.each(REUSED_EDGES)('$name, in the dark theme', async ({ name, data, ops }) => {
    setCanvasTheme(canvasThemes.dark);
    const { visibleAtRest, expectedAtRest } = await compareOperations(
      `${name}, dark theme`,
      bst,
      data,
      ops
    );
    expect(
      visibleAtRest,
      `${name}, dark theme: things the page shows at rest before and after each operation, 2 per node and 2 per link, or the comparison saw nothing`
    ).toEqual(expectedAtRest);
  });

  it.each(randomSequences(20261224, 8, 5))(
    'seed $seed: 5 random operations',
    async ({ seed, data, ops }) => {
      const { visibleAtRest, expectedAtRest } = await compareOperations(
        `seed ${seed}`,
        bst,
        data,
        ops
      );
      expect(
        visibleAtRest,
        `seed ${seed}: ${ops.map(describeOp).join(', ')} on [${data}]: things the page shows at rest before and after each operation, 2 per node and 2 per link, or the comparison saw nothing`
      ).toEqual(expectedAtRest);
    }
  );
});

describe('BSTStepAnimationProducer plays insertAll like the page, with play() once per value', () => {
  it.each([
    { name: 'into an empty tree', data: [], values: randomInserts(7, 8) },
    { name: 'into an empty tree, more values', data: [], values: randomInserts(8, 12) },
    { name: 'into a loaded tree', data: [15, 8, 22, 4], values: randomInserts(9, 5) },
    { name: 'one value into an empty tree', data: [], values: [42] },
  ])('$name', async ({ name, data, values }) => {
    const { visibleAtRest, expectedAtRest } = await compareInsertAll(name, bst, data, values);
    expect(
      visibleAtRest,
      `${name}: insertAll([${values}]) on [${data}]: things the page shows at rest afterwards, 2 per node and 2 per link, or the comparison saw nothing`
    ).toEqual(expectedAtRest);
  });
});
