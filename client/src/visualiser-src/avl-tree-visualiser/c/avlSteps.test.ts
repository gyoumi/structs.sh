import { beforeAll, describe, expect, it } from 'vitest';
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
import { treeSteps } from '@/Services/compiler/treeSteps';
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
import { type Shape, shapeOf } from '@/test/bstStepCases';
import avl from './avl.c?session';
import { avlSteps } from './avlSteps';

// The steps the AVL page shows (docs/structs-compiler.md, section 20), against
// its 69 recordings and against treeSteps' general rules. Every step's line,
// nodes, tones and edges must match, and avlSteps changes treeSteps only for
// deletes that find their value (`findOnElse`).

let session: Session;
let empty: SessionSnapshot;

beforeAll(() => {
  session = openSession(avl);
  empty = session.snapshot();
});

const compiled = (tree: Shape | null, before: PageOperation[], operation: PageOperation) => {
  buildAvl(session, empty, tree);
  before.forEach(({ command, args }) => session.apply(FUNCTIONS[command], ...args));
  const name = FUNCTIONS[operation.command];
  const run = session.call(name, ...operation.args);
  const op = operationOf(session, name);
  const schema = treeOf(session);
  const general = treeSteps(run, op, schema).map(written);
  const steps = avlSteps(run, op, schema).map(written);
  return { run, general, steps };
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

  it('changes treeSteps’ steps only for a delete that finds its value', () => {
    const changed = AVL_RECORDINGS.filter((recording) => {
      const { data, before, operation } = recording.case;
      const { general, steps } = compiled(shapeOf(data), before, operation);
      return JSON.stringify(general) !== JSON.stringify(steps);
    }).map(({ name }) => name);
    const finds = AVL_RECORDINGS.filter(({ case: { data, before, operation } }) => {
      if (operation.command !== 'delete') return false;
      buildAvl(session, empty, shapeOf(data));
      before.forEach(({ command, args }) => session.apply(FUNCTIONS[command], ...args));
      return inorderOf(readAvl(session).tree).includes(operation.args[0]);
    }).map(({ name }) => name);
    expect(
      changed,
      'the recordings avlSteps changes, against those that delete a value in the tree'
    ).toEqual(finds);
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

describe('avlSteps keeps every tree balanced and only remaps delete’s found line', () => {
  it.each([
    ...SMALL_TREES.map((c) => ({ trees: 'every tree of up to 6 nodes', ...c })),
    ...randomAvlCases(20261227, 240).map((c) => ({ trees: 'random trees', ...c })),
    ...LOPSIDED_TREES.map((c) => ({ trees: 'lopsided trees', ...c })),
  ])('on $trees: $label', ({ label, tree, op }) => {
    const operation = { command: op.command, args: [op.value] };
    const { general, steps } = compiled(tree, [], operation);
    if (op.command === 'insert' || !inorderOf(tree).includes(op.value)) {
      expect(
        steps,
        `${label}: avlSteps should match treeSteps unchanged when not deleting a present value`
      ).toEqual(general);
    } else {
      expect(
        steps.map(({ nodes, edges }) => ({ nodes, edges })),
        `${label}: avlSteps should keep treeSteps' drawn nodes and edges unchanged`
      ).toEqual(general.map(({ nodes, edges }) => ({ nodes, edges })));
    }
    const after = readAvl(session);
    expect(after.problems, `${label}: problems with avl.c's tree after`).toEqual([]);
  });
});
