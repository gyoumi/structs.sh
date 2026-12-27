// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { type CanvasTarget, withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { DataStructure } from '@/visualiser-src/common/typedefs';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { heightOf } from '@/test/avlCases';
import { describeOp, drawingOf, type Op } from '@/test/bstStage';
import { randomInserts, type Shape, shapeOf } from '@/test/bstStepCases';
import HandWrittenAVL from '@/test/handWrittenAvl/HandWrittenAVL';
import {
  drawingDifferences,
  freshStages,
  pausedController,
  SECOND_STAGE,
  settleLoad,
  STAGE,
  unlikeNew,
} from '@/test/stages';
import { stubSvgLayout } from '@/test/svgLayout';
import GraphicalAVL from './GraphicalAVL';

// The AVL page on avl.c (step 7b in docs/structs-compiler.md): every way it
// changes its tree, page lifecycle, counters, and side-by-side motion parity
// against HandWrittenAVL in jsdom. Needs `pnpm run instrumenter`.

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
const FULL = [50, 30, 20, 40, 70, 60, 80];
const ascending = (values: number[]) => [...values].sort((a, b) => a - b);

const valuesAfter = (values: number[], { command, args: [value] }: Op) => {
  if (command === 'insert') return values.includes(value) ? values : [...values, value];
  if (command === 'delete') return values.filter((v) => v !== value);
  return values;
};

type AvlLike = {
  insert(value: number): AnimationProducer;
  delete(value: number): AnimationProducer;
  inorderTraversal(): AnimationProducer;
  preorderTraversal(): AnimationProducer;
  postorderTraversal(): AnimationProducer;
};

const OPERATIONS: Record<string, (tree: AvlLike, args: number[]) => AnimationProducer> = {
  insert: (tree, [value]) => tree.insert(value),
  delete: (tree, [value]) => tree.delete(value),
  inorderTraversal: (tree) => tree.inorderTraversal(),
  preorderTraversal: (tree) => tree.preorderTraversal(),
  postorderTraversal: (tree) => tree.postorderTraversal(),
};

const loadedAvl = (data: number[], target: CanvasTarget = STAGE) => {
  const avl = withCanvasTarget(target, () => {
    const tree = new GraphicalAVL();
    tree.load([...data]);
    return tree;
  });
  settleLoad(target);
  return avl;
};

const onAvl = (avl: AvlLike, next: Op, target: CanvasTarget = STAGE) =>
  withCanvasTarget(target, () => OPERATIONS[next.command](avl, next.args));

const unbalancedAt = (root: Shape | null): number | null => {
  if (root === null) return null;
  if (Math.abs(heightOf(root.left) - heightOf(root.right)) > 1) return root.value;
  return unbalancedAt(root.left) ?? unbalancedAt(root.right);
};

const unlikeNewPage = (data: number[]) => {
  document.querySelector(SECOND_STAGE.canvas)!.innerHTML = '';
  loadedAvl(data, SECOND_STAGE);
  const want = drawingOf(SECOND_STAGE);
  const expected = data.length === 0 ? 0 : 4 * data.length - 2;
  return want.length === expected
    ? unlikeNew(want, drawingOf(STAGE))
    : [`a new page on [${data}] shows ${want.length} things, not 2 a node and 2 a link`];
};

const problemsAt = (label: string, data: number[], values: number[]): string[] => {
  const problems = unlikeNewPage(data);
  if (`${ascending(data)}` !== `${ascending(values)}`) {
    problems.unshift(`holds [${ascending(data)}], not [${ascending(values)}]`);
  }
  const bad = unbalancedAt(shapeOf(data));
  if (bad !== null) problems.unshift(`unbalanced at ${bad} in [${data}]`);
  return problems.map((problem) => `${label}: ${problem}`);
};

const playOut = (producer: AnimationProducer) => pausedController(producer).finish();

const problemsAfterEach = (avl: GraphicalAVL, ops: Op[]): string[] =>
  ops.flatMap((next) => {
    const before = avl.data;
    playOut(onAvl(avl, next));
    return problemsAt(`${describeOp(next)} on [${before}]`, avl.data, valuesAfter(before, next));
  });

const LIKE_NEW =
  'how the page differs, after an operation has played, from one just opened on the balanced tree';

describe('one operation', () => {
  it.each([
    { name: 'LL insert', data: [30, 20], next: op('insert', 10), after: [20, 10, 30] },
    { name: 'RR insert', data: [10, 20], next: op('insert', 30), after: [20, 10, 30] },
    { name: 'LR insert', data: [30, 10], next: op('insert', 20), after: [20, 10, 30] },
    { name: 'RL insert', data: [10, 30], next: op('insert', 20), after: [20, 10, 30] },
    {
      name: 'delete root with 2 children',
      data: FULL,
      next: op('delete', 50),
      after: [60, 30, 20, 40, 70, 80],
    },
    {
      name: 'delete single rebalance',
      data: [30, 20, 10, 40],
      next: op('delete', 40),
      after: [20, 10, 30],
    },
    {
      name: 'delete double rebalance',
      data: [30, 10, 20, 40],
      next: op('delete', 40),
      after: [20, 10, 30],
    },
    {
      name: 'delete multi-level rebalance',
      data: [40, 25, 15, 10, 5, 20, 35, 30, 55, 50, 45, 60],
      next: op('delete', 60),
      after: [25, 15, 10, 5, 20, 40, 35, 30, 50, 45, 55],
    },
    { name: 'duplicate insert', data: FULL, next: op('insert', 30), after: FULL },
    { name: 'missing delete', data: FULL, next: op('delete', 99), after: FULL },
    {
      name: 'inorder traversal',
      data: FULL,
      next: op('inorderTraversal'),
      after: FULL,
    },
    {
      name: 'preorder traversal',
      data: FULL,
      next: op('preorderTraversal'),
      after: FULL,
    },
    {
      name: 'postorder traversal',
      data: FULL,
      next: op('postorderTraversal'),
      after: FULL,
    },
  ])('$name', ({ data, next, after }) => {
    const avl = loadedAvl(data);
    playOut(onAvl(avl, next));
    expect(avl.data, `${describeOp(next)} on [${data}]: preorder after`).toEqual(after);
    expect(
      problemsAt(`${describeOp(next)} on [${data}]`, avl.data, valuesAfter(data, next)),
      LIKE_NEW
    ).toEqual([]);
  });
});

describe('several operations on one tree', () => {
  it.each([
    {
      name: 'rotations, 2-child delete, delete rebalance and traversals in one session',
      data: FULL,
      ops: [
        op('insert', 10),
        op('insert', 5),
        op('insert', 25),
        op('delete', 50),
        op('delete', 80),
        op('delete', 70),
        op('inorderTraversal'),
        op('preorderTraversal'),
        op('postorderTraversal'),
        op('insert', 25),
        op('delete', 999),
      ],
    },
    {
      name: 'down to an empty tree and up again',
      data: [2, 1, 3],
      ops: [
        op('delete', 2),
        op('delete', 1),
        op('delete', 3),
        op('inorderTraversal'),
        op('insert', 30),
        op('insert', 10),
        op('insert', 20),
      ],
    },
    {
      name: 'negative and 32-bit extreme values',
      data: [0, -2147483648, 2147483647],
      ops: [
        op('insert', -2147483647),
        op('insert', -2147483646),
        op('delete', 0),
        op('postorderTraversal'),
      ],
    },
  ])('$name', ({ data, ops }) =>
    expect(problemsAfterEach(loadedAvl(data), ops), LIKE_NEW).toEqual([])
  );
});

describe('insertAll and counters', () => {
  it.each([
    { name: 'into an empty tree', data: [], values: randomInserts(31, 10) },
    { name: 'into a loaded tree', data: [15, 8, 22, 4], values: randomInserts(32, 6) },
    { name: 'with values already there', data: [10, 5, 15], values: [5, 20, 10, -3, 20] },
    { name: 'nothing', data: [3, 1], values: [] },
  ])('$name', ({ name, data, values }) => {
    const avl = loadedAvl(data);
    playOut(withCanvasTarget(STAGE, () => avl.insertAll([...values])));
    expect(
      problemsAt(`insertAll([${values}]) ${name}`, avl.data, [...new Set([...data, ...values])]),
      LIKE_NEW
    ).toEqual([]);
    expect(problemsAfterEach(avl, [op('insert', 7)]), LIKE_NEW).toEqual([]);
  });

  it('tracks rotations and nodesPassed on the producer and through countersAt', () => {
    const avl = loadedAvl([]);
    const producer = withCanvasTarget(STAGE, () => avl.insertAll([3, 1, 2]));
    expect(
      { rotations: producer.rotations, nodesPassed: producer.nodesPassed },
      'insertAll([3, 1, 2]) LR double rotation: producer counters'
    ).toEqual({ rotations: 2, nodesPassed: 3 });
    const controller = pausedController(producer);
    expect(controller.countersAt(0), 'countersAt(0) before first step is empty').toEqual({});
    const atSteps = controller.stepTimes.map((t) => controller.countersAt(t));
    expect(
      atSteps.some((c) => c.rotations === 1),
      `insertAll([3, 1, 2]): countersAt passes through rotations=1 mid-double-rotation; got ${JSON.stringify(atSteps)}`
    ).toBe(true);
    expect(
      controller.countersAt(controller.duration),
      'countersAt(duration) after insertAll([3, 1, 2])'
    ).toEqual({ rotations: 2, nodesPassed: 3 });
  });
});

const loadedController = (data: number[]) => {
  const controller = withCanvasTarget(STAGE, () => {
    const made = new VisualiserController(DataStructure.AVL_TREE);
    made.loadData([...data]);
    return made;
  });
  settleLoad(STAGE);
  return controller;
};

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
  it('a link with balanced and unbalanced data (rebalances on load)', () => {
    const controller = loadedController(FULL);
    expect(problemsAfterRun(controller, op('insert', 65)), LIKE_NEW).toEqual([]);
    const balanced = [10, 5, 15, 12];
    withCanvasTarget(STAGE, () => controller.loadData([...balanced]));
    settleLoad(STAGE);
    expect(problemsAt(`link [${balanced}]`, controller.data, balanced), LIKE_NEW).toEqual([]);
    const unbalanced = [1, 2, 3, 4, 5, 6, 7];
    withCanvasTarget(STAGE, () => controller.loadData([...unbalanced]));
    settleLoad(STAGE);
    expect(controller.data, `loadData([${unbalanced}]): rebalanced preorder`).toEqual([
      4, 2, 1, 3, 6, 5, 7,
    ]);
    expect(problemsAt(`link [${unbalanced}]`, controller.data, unbalanced), LIKE_NEW).toEqual([]);
    expect(problemsAfterRun(controller, op('delete', 4)), LIKE_NEW).toEqual([]);
    expect(problemsAfterRun(controller, op('preorderTraversal')), LIKE_NEW).toEqual([]);
  });

  it('Clear and New', () => {
    const controller = loadedController(FULL);
    withCanvasTarget(STAGE, () => controller.clearDataStructure());
    expect(problemsAt('Clear', controller.data, []), LIKE_NEW).toEqual([]);
    expect(problemsAfterRun(controller, op('insert', 5)), LIKE_NEW).toEqual([]);
    withCanvasTarget(STAGE, () => controller.generateDataStructure());
    settleLoad(STAGE);
    const generated = controller.data;
    expect(generated.length, `New gave [${generated}]: node count`).toBeGreaterThan(0);
    expect(problemsAt(`New [${generated}]`, generated, generated), LIKE_NEW).toEqual([]);
    expect(problemsAfterRun(controller, op('delete', generated[0])), LIKE_NEW).toEqual([]);
  });

  it('a theme switch, which draws the tree again in the other colours', () => {
    const avl = loadedAvl(FULL);
    expect(problemsAfterEach(avl, [op('delete', 50)]), LIKE_NEW).toEqual([]);
    const state = avl.snapshotState();
    const before = avl.data;
    setCanvasTheme(canvasThemes.dark);
    freshStages();
    const rebuilt = withCanvasTarget(STAGE, () => {
      const tree = new GraphicalAVL();
      tree.restoreState(state);
      return tree;
    });
    settleLoad(STAGE);
    expect(rebuilt.data, 'the tree after the switch, in preorder').toEqual(before);
    expect(problemsAt('after the switch', rebuilt.data, before), LIKE_NEW).toEqual([]);
    expect(problemsAfterEach(rebuilt, [op('insert', 10), op('insert', 5)]), LIKE_NEW).toEqual([]);
  });
});

it('two trees run in turn, as beside Structs CRUMBS, without touching each other', () => {
  const ours = loadedAvl(FULL);
  const theirs = loadedAvl([3, 1, 2], SECOND_STAGE);
  playOut(onAvl(theirs, op('insert', 4), SECOND_STAGE));
  playOut(onAvl(ours, op('delete', 30)));
  playOut(onAvl(theirs, op('insert', 5), SECOND_STAGE));
  expect(theirs.data, '[2, 1, 3], then insert(4), insert(5)').toEqual([2, 1, 4, 3, 5]);
  expect(ours.data, `[${FULL}], then delete(30)`).toEqual([50, 40, 20, 70, 60, 80]);
  expect(
    problemsAt('first tree after both ran', ours.data, [50, 40, 20, 70, 60, 80]),
    LIKE_NEW
  ).toEqual([]);
});

const loadedHandWritten = (data: number[], target: CanvasTarget = SECOND_STAGE) => {
  const avl = withCanvasTarget(target, () => {
    const tree = new HandWrittenAVL();
    tree.load([...data]);
    return tree;
  });
  settleLoad(target);
  return avl;
};

describe('side-by-side motion parity with HandWrittenAVL', () => {
  it.each([
    { name: 'LL insert with inner subtree', data: [40, 20, 10, 30, 50], next: op('insert', 5) },
    { name: 'RR insert with inner subtree', data: [20, 10, 40, 30, 50], next: op('insert', 60) },
    { name: 'LR double-rotation insert', data: [50, 20, 10, 40, 60], next: op('insert', 30) },
    { name: 'RL double-rotation insert', data: [20, 10, 50, 30, 60], next: op('insert', 40) },
    { name: '2-child delete with value fade', data: FULL, next: op('delete', 50) },
    { name: 'delete with single rebalance', data: [30, 20, 10, 40], next: op('delete', 40) },
    { name: 'delete with double rebalance', data: [30, 10, 20, 40], next: op('delete', 40) },
    { name: 'inorder traversal', data: FULL, next: op('inorderTraversal') },
    { name: 'preorder traversal', data: FULL, next: op('preorderTraversal') },
    { name: 'postorder traversal', data: FULL, next: op('postorderTraversal') },
  ])(
    '$name matches stepTimes, duration, line, bounds, counters and drawings',
    ({ name, data, next }) => {
      const compiled = loadedAvl(data, STAGE);
      const hand = loadedHandWritten(data, SECOND_STAGE);
      const compiledCtrl = pausedController(onAvl(compiled, next, STAGE));
      const handCtrl = pausedController(onAvl(hand, next, SECOND_STAGE));
      const what = `${name} (${describeOp(next)} on [${data}])`;

      expect(compiledCtrl.duration, `${what}: timeline duration`).toBe(handCtrl.duration);
      expect(compiledCtrl.stepTimes, `${what}: stepTimes`).toEqual(handCtrl.stepTimes);

      let prev = 0;
      const samples = compiledCtrl.stepTimes.flatMap((t) => {
        const mid = Math.round((prev + t) / 2);
        prev = t;
        return [
          { label: `mid ${mid}ms`, time: mid },
          { label: `settled ${t}ms`, time: t },
        ];
      });

      samples.forEach(({ label, time }) => {
        compiledCtrl.seekTime(time);
        handCtrl.seekTime(time);
        expect(compiledCtrl.currentLine, `${what} @ ${label}: currentLine`).toBe(
          handCtrl.currentLine
        );
        expect(compiledCtrl.boundsAt(time), `${what} @ ${label}: boundsAt`).toEqual(
          handCtrl.boundsAt(time)
        );
        if (next.command === 'insert') {
          expect(compiledCtrl.countersAt(time), `${what} @ ${label}: countersAt`).toEqual(
            handCtrl.countersAt(time)
          );
        } else if (next.command === 'delete') {
          expect(
            compiledCtrl.countersAt(time).rotations,
            `${what} @ ${label}: rotations counter`
          ).toBe(handCtrl.countersAt(time).rotations);
        }
        expect(
          drawingDifferences(drawingOf(SECOND_STAGE), drawingOf(STAGE)),
          `${what} @ ${label}: drawing differences (expected HandWrittenAVL vs actual GraphicalAVL)`
        ).toEqual([]);
      });
    }
  );

  it('fades the replaced node label out and back in mid-step on 2-child delete', () => {
    const compiled = loadedAvl(FULL, STAGE);
    const hand = loadedHandWritten(FULL, SECOND_STAGE);
    const compiledCtrl = pausedController(onAvl(compiled, op('delete', 50), STAGE));
    const handCtrl = pausedController(onAvl(hand, op('delete', 50), SECOND_STAGE));

    const valueStepIndex = compiledCtrl.stepTimes.findIndex((t) => {
      compiledCtrl.seekTime(t);
      return compiledCtrl.currentLine === 19;
    });
    expect(valueStepIndex, 'delete(50) on FULL: step on line 19 (updateNodeValue)').toBeGreaterThan(
      0
    );

    const start = compiledCtrl.stepTimes[valueStepIndex - 1] + 25;
    const end = compiledCtrl.stepTimes[valueStepIndex];
    const quarter = Math.round(start + (end - start) * 0.25);
    const midpoint = Math.round(start + (end - start) * 0.5);
    const threeQuarters = Math.round(start + (end - start) * 0.75);

    const rootLabel = (target: CanvasTarget) => {
      const label = document.querySelectorAll(`${target.canvas} > text`)[0];
      return {
        text: label.textContent,
        opacity: Math.round(Number(label.getAttribute('opacity')) * 100) / 100,
      };
    };

    [quarter, midpoint, threeQuarters].forEach((time) => {
      compiledCtrl.seekTime(time);
      handCtrl.seekTime(time);
      expect(
        rootLabel(STAGE),
        `delete(50) updateNodeValue @ ${time}ms: compiled vs HandWrittenAVL root label`
      ).toEqual(rootLabel(SECOND_STAGE));
    });

    compiledCtrl.seekTime(quarter);
    expect(rootLabel(STAGE).text, 'quarter-way through fade: still old value 50').toBe('50');
    expect(rootLabel(STAGE).opacity, 'quarter-way through fade: partially faded').toBeLessThan(1);
    compiledCtrl.seekTime(threeQuarters);
    expect(rootLabel(STAGE).text, 'three-quarters through fade: switched to successor 60').toBe(
      '60'
    );
    expect(rootLabel(STAGE).opacity, 'three-quarters through fade: fading back in').toBeGreaterThan(
      0
    );
  });
});
