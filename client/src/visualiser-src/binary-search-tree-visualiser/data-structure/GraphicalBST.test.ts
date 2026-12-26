// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { DataStructure } from '@/visualiser-src/common/typedefs';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { describeOp, drawingOf, loadedBst, onBst, type Op } from '@/test/bstStage';
import { CLASSES, classOf, randomCases, randomInserts, randomSequences } from '@/test/bstStepCases';
import {
  freshStages,
  pausedController,
  SECOND_STAGE,
  settleLoad,
  STAGE,
  unlikeNew,
} from '@/test/stages';
import { stubSvgLayout } from '@/test/svgLayout';
import GraphicalBST from './GraphicalBST';

// The BST page on bst.c (step 3 in docs/structs-compiler.md), through every
// way it changes its tree: operations one after another, a theme switch, New,
// Clear and a link. After each, it has to hold the right values and look
// exactly like a page that has just opened on them, so nothing an operation
// moved, hid or lit is left behind, and the next one starts from what is
// drawn. How an operation looks on the way is recorded in a browser
// (e2e/tests/visualiser-motion.spec.ts). Needs the instrumenter built first:
// `pnpm run instrumenter`.

stubSvgLayout();
beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  freshStages();
});
afterEach(() => {
  setCanvasTheme();
  vi.restoreAllMocks();
});

const op = (command: string, ...args: number[]): Op => ({ command, args });

const FULL = [50, 30, 70, 20, 40, 60, 80];

const ascending = (values: number[]) => [...values].sort((a, b) => a - b);

/** The values in a tree that held `values`, after `op`. */
const valuesAfter = (values: number[], { command, args: [value] }: Op) => {
  if (command === 'insert') return values.includes(value) ? values : [...values, value];
  if (command === 'delete') return values.filter((v) => v !== value);
  return values;
};

/** What STAGE shows that a page just opened on `data` wouldn't, and the other way round. */
const unlikeNewPage = (data: number[]) => {
  document.querySelector(SECOND_STAGE.canvas)!.innerHTML = '';
  loadedBst(data, SECOND_STAGE);
  const want = drawingOf(SECOND_STAGE);
  const expected = data.length === 0 ? 0 : 4 * data.length - 2;
  return want.length === expected
    ? unlikeNew(want, drawingOf(STAGE))
    : [`a new page on [${data}] shows ${want.length} things, not 2 a node and 2 a link`];
};

/** How STAGE, whose tree has the preorder `data`, isn't a new page on a tree of `values`. */
const problemsAt = (label: string, data: number[], values: number[]): string[] => {
  const problems = unlikeNewPage(data);
  if (`${ascending(data)}` !== `${ascending(values)}`) {
    problems.unshift(`holds [${ascending(data)}], not [${ascending(values)}]`);
  }
  return problems.map((problem) => `${label}: ${problem}`);
};

/** Plays a producer to its end, as the page has it before its next operation. */
const playOut = (producer: AnimationProducer) => pausedController(producer).finish();

/** Runs `ops` one after another on one tree: how the page isn't like a new one after each. */
const problemsAfterEach = (bst: GraphicalBST, ops: Op[]): string[] =>
  ops.flatMap((next) => {
    const before = bst.data;
    playOut(onBst(bst, next));
    return problemsAt(`${describeOp(next)} on [${before}]`, bst.data, valuesAfter(before, next));
  });

const LIKE_NEW =
  'how the page differs, after an operation has played, from one just opened on the values it should hold';

const CASES = randomCases(20261225, 12);

describe('one operation', () => {
  it('is tried on every shape of tree it handles differently', () => {
    const covered = new Set(CASES.map(({ data, op: random }) => classOf(data, random)));
    expect(
      Object.values(CLASSES)
        .flat()
        .filter((kind) => !covered.has(kind)),
      'kinds of case no random case has'
    ).toEqual([]);
  });

  it.each(CASES)('seed $seed: $wanted', ({ data, op: random }) => {
    expect(problemsAfterEach(loadedBst(data), [random]), LIKE_NEW).toEqual([]);
  });
});

describe('several operations on one tree', () => {
  it.each([
    {
      name: 'every operation in turn',
      data: FULL,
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
    {
      name: 'negative and 32-bit extreme values',
      data: [0, -2147483648, 2147483647, -1, 1],
      ops: [
        op('insert', -2147483647),
        op('rotateLeft', -2147483648),
        op('rotateRight', 2147483647),
        op('delete', 0),
        op('postorderTraversal'),
      ],
    },
  ])('$name', ({ data, ops }) =>
    expect(problemsAfterEach(loadedBst(data), ops), LIKE_NEW).toEqual([])
  );

  it.each(randomSequences(20261226, 8, 6))('seed $seed', ({ data, ops }) =>
    expect(problemsAfterEach(loadedBst(data), ops), LIKE_NEW).toEqual([])
  );

  it('works on 99 values loaded in sorted order, a chain', () => {
    const sorted = Array.from({ length: 99 }, (_, i) => i + 1);
    expect(
      problemsAfterEach(loadedBst(sorted), [op('insert', 100), op('delete', 50)]),
      LIKE_NEW
    ).toEqual([]);
  });
});

describe('insertAll', () => {
  it.each([
    { name: 'into an empty tree', data: [], values: randomInserts(31, 10) },
    { name: 'into a loaded tree', data: [15, 8, 22, 4], values: randomInserts(32, 6) },
    { name: 'with values already there', data: [10, 5, 15], values: [5, 20, 10, -3, 20] },
    { name: 'nothing', data: [3, 1], values: [] },
  ])('$name', ({ name, data, values }) => {
    const bst = loadedBst(data);
    playOut(withCanvasTarget(STAGE, () => bst.insertAll([...values])));
    expect(
      problemsAt(`insertAll([${values}]) ${name}`, bst.data, [...new Set([...data, ...values])]),
      LIKE_NEW
    ).toEqual([]);
    expect(problemsAfterEach(bst, [op('insert', 7)]), LIKE_NEW).toEqual([]);
  });
});

describe('a rotation the tree has no node to do', () => {
  it.each([
    { name: 'a value not in the tree', data: FULL, refused: op('rotateLeft', 45) },
    { name: 'a leaf', data: FULL, refused: op('rotateRight', 80) },
    { name: 'left, with only a left child', data: [50, 30, 20], refused: op('rotateLeft', 30) },
    { name: 'right, with only a right child', data: [50, 70, 80], refused: op('rotateRight', 70) },
    { name: 'an empty tree', data: [], refused: op('rotateLeft', 5) },
  ])('$name: shows the code, plays nothing, keeps the tree', ({ data, refused }) => {
    const bst = loadedBst(data);
    const before = bst.data;
    const what = `${describeOp(refused)} on [${before}]`;
    const producer = onBst(bst, refused);
    expect(producer.code, `${what}: the code shown, the rotation's`).toContain(
      refused.command === 'rotateLeft' ? 'rotate_left(' : 'rotate_right('
    );
    expect(
      producer.allRunners.flatMap((info) => info.runners).length,
      `${what}: runners, so nothing plays`
    ).toBe(0);
    expect(bst.data, `${what}: the tree afterwards`).toEqual(before);
    expect(problemsAt(what, bst.data, data), LIKE_NEW).toEqual([]);
    expect(problemsAfterEach(bst, [op('insert', 45), op('inorderTraversal')]), LIKE_NEW).toEqual(
      []
    );
  });
});

/** The page's controller on STAGE, with `data` loaded and at rest. */
const loadedController = (data: number[]) => {
  const controller = withCanvasTarget(STAGE, () => {
    const made = new VisualiserController(DataStructure.BINARY_SEARCH_TREE);
    made.loadData([...data]);
    return made;
  });
  settleLoad(STAGE);
  return controller;
};

/** Runs `next` through VisualiserController.doOperation, as Run does: its message, and how the page isn't like a new one. */
const problemsAfterRun = (controller: VisualiserController, next: Op): string[] => {
  const before = controller.data;
  const what = `Run ${describeOp(next)} on [${before}]`;
  const error = withCanvasTarget(STAGE, () =>
    controller.doOperation(next.command, () => {}, ...next.args.map(String))
  );
  controller.finish();
  return [
    ...(error ? [`${what}: refused, "${error}"`] : []),
    ...problemsAt(what, controller.data, valuesAfter(before, next)),
  ];
};

describe('the page’s other ways to change the tree, and Run after each', () => {
  it('a link', () => {
    const controller = loadedController(FULL);
    expect(problemsAfterRun(controller, op('insert', 65)), LIKE_NEW).toEqual([]);
    const linked = [10, 5, 15, 12];
    withCanvasTarget(STAGE, () => controller.loadData([...linked]));
    settleLoad(STAGE);
    expect(problemsAt(`the link to [${linked}]`, controller.data, linked), LIKE_NEW).toEqual([]);
    expect(problemsAfterRun(controller, op('delete', 10)), LIKE_NEW).toEqual([]);
    expect(problemsAfterRun(controller, op('preorderTraversal')), LIKE_NEW).toEqual([]);
  });

  it('Clear', () => {
    const controller = loadedController(FULL);
    expect(problemsAfterRun(controller, op('delete', 50)), LIKE_NEW).toEqual([]);
    withCanvasTarget(STAGE, () => controller.clearDataStructure());
    expect(problemsAt('Clear', controller.data, []), LIKE_NEW).toEqual([]);
    expect(problemsAfterRun(controller, op('insert', 5)), LIKE_NEW).toEqual([]);
    expect(problemsAfterRun(controller, op('insert', 3)), LIKE_NEW).toEqual([]);
  });

  it('New', () => {
    const controller = loadedController(FULL);
    expect(problemsAfterRun(controller, op('delete', 50)), LIKE_NEW).toEqual([]);
    withCanvasTarget(STAGE, () => controller.generateDataStructure());
    settleLoad(STAGE);
    const generated = controller.data;
    expect(generated.length, `New gave [${generated}]: how many values`).toBeGreaterThan(0);
    expect(problemsAt(`New gave [${generated}]`, generated, generated), LIKE_NEW).toEqual([]);
    expect(problemsAfterRun(controller, op('delete', generated[0])), LIKE_NEW).toEqual([]);
  });

  it('a theme switch, which draws the tree again in the other colours', () => {
    const bst = loadedBst(FULL);
    expect(problemsAfterEach(bst, [op('delete', 50)]), LIKE_NEW).toEqual([]);
    const state = bst.snapshotState();
    const before = bst.data;
    setCanvasTheme(canvasThemes.dark);
    freshStages();
    const rebuilt = withCanvasTarget(STAGE, () => {
      const tree = new GraphicalBST();
      tree.restoreState(state);
      return tree;
    });
    settleLoad(STAGE);
    expect(rebuilt.data, 'the tree after the switch, in preorder').toEqual(before);
    expect(problemsAt('after the switch', rebuilt.data, before), LIKE_NEW).toEqual([]);
    expect(problemsAfterEach(rebuilt, [op('rotateLeft', 60), op('insert', 55)]), LIKE_NEW).toEqual(
      []
    );
  });
});

it('two trees run in turn, as beside Structs CRUMBS, without touching each other', () => {
  const ours = loadedBst(FULL);
  const theirs = loadedBst([3, 1, 2], SECOND_STAGE);
  playOut(onBst(theirs, op('insert', 9), SECOND_STAGE));
  playOut(onBst(ours, op('delete', 30)));
  playOut(onBst(theirs, op('delete', 3), SECOND_STAGE));
  expect(theirs.data, '[3, 1, 2], then insert(9), delete(3)').toEqual([9, 1, 2]);
  expect(ours.data, `[${FULL}], then delete(30)`).toEqual([50, 40, 20, 70, 60, 80]);
  expect(
    problemsAt('the first tree, after both ran', ours.data, [50, 40, 20, 70, 60, 80]),
    LIKE_NEW
  ).toEqual([]);
});
