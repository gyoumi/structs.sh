import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  AVL_RECORDINGS,
  type AvlRecording,
  describeRecording,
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
  everyAvlTree,
  inorderOf,
  levelsOf,
  lopsidedAvlTree,
  preorderOf,
  randomAvlCases,
} from '@/test/avlCases';
import { type Shape, shapeOf } from '@/test/bstStepCases';
import avl from './avl.c?session';
import { type AvlOperation, type AvlProgram, levelOrder, openAvl } from './avlProgram';
import { avlSteps } from './avlSteps';

// c/avlProgram.ts (step 7a, docs/structs-compiler.md, section 20): avl.c opened
// once for the app, the code each operation shows, and run() on a tree given in
// preorder. Every run is checked against a session on the same avl.c driven
// directly. Needs the instrumenter built first: `pnpm run instrumenter`.

const OPERATIONS: AvlOperation[] = [
  'insert',
  'delete',
  'inorder_traversal',
  'preorder_traversal',
  'postorder_traversal',
];

let session: Session;
let empty: SessionSnapshot;
let program: AvlProgram;

beforeAll(() => {
  session = openSession(avl);
  empty = session.snapshot();
  program = openAvl();
});

const describeCall = (operation: string, values: number[], args: number[]) =>
  `run('${operation}', [${values}]${args.map((a) => `, ${a}`).join('')})`;

/** What a session on avl.c gives for `operation` on `tree`, through avlSteps. */
const direct = (operation: AvlOperation, tree: Shape | null, args: number[]) => {
  buildAvl(session, empty, tree);
  const run = session.call(operation, ...args);
  expect(
    run.end,
    `a session on avl.c with [${preorderOf(tree)}] (preorder): ${operation}(${args}) (${describeRun(run)})`
  ).toEqual({ returned: true });
  return avlSteps(run, operationOf(session, operation), treeOf(session));
};

const expectLikeDirect = (operation: AvlOperation, tree: Shape | null, args: number[]) => {
  const values = preorderOf(tree);
  const got = program.run(operation, values, ...args);
  const want = direct(operation, tree, args);
  expect(
    got,
    `program.${describeCall(operation, values, args)}: the steps, node keys included, against a session on avl.c driven directly through avlSteps.\nExpected (line | nodes | edges):\n${describeSteps(want.map(written))}\nActual:\n${describeSteps(got.map(written))}`
  ).toEqual(want);
  return got;
};

const TREES = [
  ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap((nodes) =>
    everyAvlTree(nodes).map((tree, i) => ({ name: `${nodes} nodes, shape ${i + 1}`, tree }))
  ),
  ...(['left', 'right'] as const).map((side) => ({
    name: `as lopsided as an AVL tree can be, taller on the ${side}`,
    tree: lopsidedAvlTree(6, side),
  })),
  ...randomAvlCases(900, 30).map(({ label, tree }) => ({ name: label, tree })),
];

/** Inserts `values` into avl.c in order: the tree it builds, and the inserts that rotated. */
const inserted = (values: number[]) => {
  session.restore(empty);
  const rotated = values.filter((value) =>
    session.call('insert', value).steps.some((step) => step.function.startsWith('rotate_'))
  );
  return { preorder: preorderOf(readAvl(session).tree), rotated };
};

describe('levelOrder', () => {
  it.each(TREES)('rebuilds the same tree with no rotation: $name', ({ tree }) => {
    const preorder = preorderOf(tree);
    const order = levelOrder([...preorder]);
    expect(
      order,
      `levelOrder([${preorder}]): the tree's values a level at a time, left to right`
    ).toEqual(levelsOf(tree));
    expect(
      inserted(order),
      `inserting levelOrder([${preorder}]) = [${order}] into avl.c in that order: the tree built, in preorder, and the inserts that rotated`
    ).toEqual({ preorder, rotated: [] });
  });

  it('is needed for the spec’s 40, 25, 15, 10, 5, ..., which rotates when inserted in preorder', () => {
    const preorder = [40, 25, 15, 10, 5, 20, 35, 30, 55, 50, 45, 60];
    expect(levelOrder(preorder), `levelOrder([${preorder}])`).toEqual([
      40, 25, 55, 15, 35, 50, 60, 10, 20, 30, 45, 5,
    ]);
    const asGiven = inserted(preorder);
    expect(
      asGiven.rotated.length,
      `inserting [${preorder}] into avl.c as given: inserts that rotated`
    ).toBeGreaterThan(0);
    expect(
      asGiven.preorder,
      `inserting [${preorder}] into avl.c as given: a different tree from the one drawn`
    ).not.toEqual(preorder);
    expect(
      inserted(levelOrder(preorder)),
      `inserting levelOrder([${preorder}]) into avl.c: the tree built, and the inserts that rotated`
    ).toEqual({ preorder, rotated: [] });
  });

  it('doesn’t change the array it is given', () => {
    const given = [40, 25, 15, 55];
    levelOrder(given);
    expect(given, 'the array given to levelOrder([40, 25, 15, 55]), after the call').toEqual([
      40, 25, 15, 55,
    ]);
  });
});

describe('opening avl.c', () => {
  it('opens avl.c once for the app: openAvl gives the same program every time', () => {
    expect(openAvl(), 'openAvl() called again: the same program object').toBe(program);
  });

  it.each(OPERATIONS)('code(%s) is the C of the function it runs', (operation) => {
    expect(
      program.code(operation),
      `program.code('${operation}'), against the operation's code in avl.c (avl.test.ts checks that against what the page was recorded showing)`
    ).toBe(operationOf(session, operation).code);
  });
});

/** The drawn tree a recording's operation runs on, once its `before` operations have run. */
const drawnTree = ({ case: { data, before } }: AvlRecording) => {
  buildAvl(session, empty, shapeOf(data));
  before.forEach(({ command, args }) => session.apply(FUNCTIONS[command], ...args));
  return readAvl(session).tree;
};

describe('program.run', () => {
  it('has a recording of every operation', () => {
    expect(
      [...new Set(AVL_RECORDINGS.map((r) => FUNCTIONS[r.case.operation.command]))].sort(),
      'the operations of the page recordings used below'
    ).toEqual([...OPERATIONS].sort());
  });

  it.each(AVL_RECORDINGS)('gives the page’s steps on the drawn tree: $name', (recording) => {
    const { command, args } = recording.case.operation;
    const tree = drawnTree(recording);
    const operation = FUNCTIONS[command] as AvlOperation;
    const steps = expectLikeDirect(operation, tree, args).map(written);
    const expected = writtenRecording(recording);
    expect(
      steps,
      `program.${describeCall(operation, preorderOf(tree), args)}: the page's recording of ${describeRecording(recording)}.\nExpected (line | nodes | edges):\n${describeSteps(expected)}\nActual:\n${describeSteps(steps)}`
    ).toEqual(expected);
  });

  it('runs each call on its own tree: earlier calls change nothing', () => {
    const values = [50, 30, 20, 40, 70, 60, 80];
    const first = program.run('delete', values, 50);
    program.run('insert', values, 45);
    program.run('delete', [9, 3, 12], 9);
    program.run('inorder_traversal', []);
    expect(
      program.run('delete', values, 50),
      `program.${describeCall('delete', values, [50])} after an insert, a delete and a traversal on other trees: the same steps as the first time`
    ).toEqual(first);
    expectLikeDirect('delete', shapeOf(values), [50]);
  });

  it('runs on a tree of 88 nodes that inserting in preorder wouldn’t build', () => {
    const tree = lopsidedAvlTree(9, 'left');
    const values = inorderOf(tree);
    expect(values.length, 'the most lopsided AVL tree of height 9: its nodes').toBe(88);
    expectLikeDirect('delete', tree, [values[values.length - 1]]);
    const last = expectLikeDirect('insert', tree, [5]).at(-1);
    expect(
      last?.nodes.map((node) => node.value),
      'program.run(insert, 88 values from 10 to 880, 5): the values on its last step, by column'
    ).toEqual([5, ...values]);
  });
});

describe('when the browser can’t compile avl.c', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('throws, and the next call opens it', async () => {
    vi.resetModules();
    const fresh = await import('./avlProgram');
    const refused = new RangeError('The test refused to compile it.');
    const compile = vi.spyOn(WebAssembly, 'Module').mockImplementation(function refuse() {
      throw refused;
    } as unknown as typeof WebAssembly.Module);
    expect(
      () => fresh.openAvl(),
      'openAvl() while new WebAssembly.Module throws: it throws that error'
    ).toThrow(refused.message);
    expect(
      () => fresh.openAvl(),
      'openAvl() called again while it still can’t compile: it tries, and throws, again'
    ).toThrow(refused.message);
    compile.mockRestore();
    const opened = fresh.openAvl();
    expect(
      opened
        .run('insert', [20, 10], 30)
        .at(-1)
        ?.nodes.map((node) => node.value),
      "openAvl() once it can compile again, then run('insert', [20, 10], 30): the values on its last step"
    ).toEqual([10, 20, 30]);
    expect(fresh.openAvl(), 'openAvl() after that: the same program').toBe(opened);
  });
});
