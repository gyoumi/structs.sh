// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AVL_FILES,
  AVL_RECORDING_COUNT,
  AVL_RECORDINGS,
  AVL_RECORDINGS_DIR,
  describeRecording,
  type PageOperation,
} from '@/Services/compiler/__tests__/avlRecordings';
import { buildAvl, readAvl } from '@/Services/compiler/__tests__/avlTree';
import { FUNCTIONS, writtenRecording } from '@/Services/compiler/__tests__/pageRecordings';
import {
  describeRun,
  describeSteps,
  operationOf,
  treeOf,
  written,
} from '@/Services/compiler/__tests__/treeStepsTestKit';
import { openSession, type Session, type SessionSnapshot } from '@/Services/debugger/wasm/session';
import {
  type AvlCase,
  everyAvlTree,
  everyOperationOn,
  inorderOf,
  lopsidedAvlTree,
  preorderOf,
  randomAvlCases,
} from '@/test/avlCases';
import { runOnPage } from '@/test/avlPage';
import { type Shape, shapeOf } from '@/test/bstStepCases';
import { stubSvgLayout } from '@/test/svgLayout';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import avl from './avl.c?session';
import { avlSteps } from './avlSteps';

// The steps the AVL page shows (step 7a, docs/structs-compiler.md, section 20),
// with no differences allowed: against its 69 recordings, and against the
// hand-written page itself, run in jsdom (@/test/avlPage), on trees that the
// recordings don't have. Every step's line, nodes, tones and edges must match.

stubSvgLayout();

let session: Session;
let empty: SessionSnapshot;

beforeAll(() => {
  setCanvasTheme(canvasThemes.light);
  session = openSession(avl);
  empty = session.snapshot();
});
afterAll(() => setCanvasTheme());

const compiled = (tree: Shape | null, before: PageOperation[], operation: PageOperation) => {
  buildAvl(session, empty, tree);
  before.forEach(({ command, args }) => session.apply(FUNCTIONS[command], ...args));
  const name = FUNCTIONS[operation.command];
  const run = session.call(name, ...operation.args);
  const steps = avlSteps(run, operationOf(session, name), treeOf(session));
  return { run, steps: steps.map(written) };
};

describe('the AVL page’s recordings', () => {
  it(`are all ${AVL_RECORDING_COUNT} files, and avl.c has every operation in them`, () => {
    expect(AVL_FILES.length, `the .json files in e2e/fixtures/${AVL_RECORDINGS_DIR}`).toBe(
      AVL_RECORDING_COUNT
    );
    const functions = AVL_RECORDINGS.flatMap(({ case: { before, operation } }) =>
      [...before, operation].map(({ command }) => FUNCTIONS[command])
    );
    expect(
      [...new Set(functions)].sort(),
      'the operations the recordings run, against those in avl.c'
    ).toEqual(session.visual.operations.map((op) => op.function).sort());
  });
});

describe('avlSteps against the page’s recordings', () => {
  it.each(AVL_RECORDINGS)('gives exactly the page’s steps for $name', (recording) => {
    const { data, before, operation } = recording.case;
    const { run, steps } = compiled(shapeOf(data), before, operation);
    const expected = writtenRecording(recording);
    expect(
      steps,
      [
        `${recording.name}: avlSteps for ${describeRecording(recording)}, every step as line | nodes | edges`,
        `Expected, the page's recording:\n${describeSteps(expected)}`,
        `Actual:\n${describeSteps(steps)}`,
        `The run (function:line@depth): ${describeRun(run)}`,
      ].join('\n')
    ).toEqual(expected);
  });
});

describe('the hand-written page in jsdom', () => {
  // So that a difference below is one between avlSteps and the page, not a mistake in reading it.
  it.each(AVL_RECORDINGS)('is read as the recording has it: $name', (recording) => {
    const { data, before, operation } = recording.case;
    const { steps } = runOnPage(data, before, operation);
    const expected = writtenRecording(recording);
    expect(
      steps,
      `${describeRecording(recording)} on GraphicalAVL in jsdom, read by @/test/avlPage, against the recording from the browser.\nExpected (line | nodes | edges):\n${describeSteps(expected)}\nActual:\n${describeSteps(steps)}`
    ).toEqual(expected);
  });
});

/** 1, 1, 2, 1, 4, 6 and 4 trees, with every insert and delete that differs. */
const SMALL_TREES = [0, 1, 2, 3, 4, 5, 6].flatMap((nodes) =>
  everyAvlTree(nodes).flatMap(everyOperationOn)
);

/** Trees where one delete can rotate at every level. */
const LOPSIDED_TREES = (['left', 'right'] as const).flatMap((side) =>
  [5, 6].flatMap((height) => {
    const tree = lopsidedAvlTree(height, side);
    return inorderOf(tree).map(
      (value): AvlCase => ({
        label: `delete(${value}) on [${preorderOf(tree)}]`,
        tree,
        op: { command: 'delete', value },
      })
    );
  })
);

describe('avlSteps against the hand-written page', () => {
  it.each([
    ...SMALL_TREES.map((c) => ({ trees: 'every tree of up to 6 nodes', ...c })),
    ...randomAvlCases(20261227, 240).map((c) => ({ trees: 'random trees', ...c })),
    ...LOPSIDED_TREES.map((c) => ({ trees: 'lopsided trees', ...c })),
  ])('on $trees: $label', ({ label, tree, op }) => {
    const operation = { command: op.command, args: [op.value] };
    const { run, steps } = compiled(tree, [], operation);
    const page = runOnPage(preorderOf(tree), [], operation);
    const firstWrong = page.steps.findIndex(
      (step, i) => JSON.stringify(step) !== JSON.stringify(steps[i])
    );
    const at = firstWrong === -1 ? page.steps.length : firstWrong;
    expect(
      steps,
      [
        `${label} (preorder): avlSteps' steps against the hand-written page's, as line | nodes | edges.`,
        `The first difference is at step ${at + 1}. Steps: expected ${page.steps.length}, actual ${steps.length}.`,
        `Lines: expected ${page.steps.map((s) => s.line)}, actual ${steps.map((s) => s.line)}.`,
        `Expected, the page:\n${describeSteps(page.steps)}`,
        `Actual:\n${describeSteps(steps)}`,
        `The run (function:line@depth): ${describeRun(run)}`,
      ].join('\n')
    ).toEqual(page.steps);
    const after = readAvl(session);
    expect(
      preorderOf(after.tree),
      `${label}: the tree avl.c holds after, in preorder, against the hand-written page's`
    ).toEqual(page.data);
    expect(after.problems, `${label}: problems with avl.c's tree after`).toEqual([]);
  });

  it('covers all four kinds, and trees of 1 to 25 nodes', () => {
    const cases = randomAvlCases(20261227, 240);
    const count = (command: string, inTree: boolean) =>
      cases.filter(
        ({ tree, op }) => op.command === command && inorderOf(tree).includes(op.value) === inTree
      ).length;
    expect(
      {
        insertNew: count('insert', false),
        insertDuplicate: count('insert', true),
        deletePresent: count('delete', true),
        deleteMissing: count('delete', false),
      },
      'the 240 random cases by kind'
    ).toEqual({ insertNew: 60, insertDuplicate: 60, deletePresent: 60, deleteMissing: 60 });
    const sizes = cases.map(({ tree }) => inorderOf(tree).length);
    expect(
      [Math.min(...sizes), Math.max(...sizes) > 20, Math.max(...sizes) <= 25],
      `the random trees' sizes [${[...new Set(sizes)].sort((a, b) => a - b)}]: the smallest, whether one has over 20 nodes, and whether all have 25 or fewer`
    ).toEqual([1, true, true]);
  });
});
