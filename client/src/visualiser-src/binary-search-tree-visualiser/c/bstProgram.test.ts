import { beforeAll, describe, expect, it } from 'vitest';
import { FUNCTIONS, RECORDINGS } from '@/Services/compiler/__tests__/pageRecordings';
import {
  describeRun,
  describeSteps,
  operationOf,
  sessionWith,
  treeOf,
  written,
} from '@/Services/compiler/__tests__/treeStepsTestKit';
import {
  deleteCodeSnippet,
  insertCodeSnippet,
  rotateLeftCodeSnippet,
  rotateRightCodeSnippet,
} from '@/test/handWrittenBst/codeSnippets';
import type { Session, SessionSnapshot } from '@/Services/debugger/wasm/session';
import {
  inorderTraversalCodeSnippet,
  postorderTraversalCodeSnippet,
  preorderTraversalCodeSnippet,
} from '../util/codeSnippets';
import { type BstOperation, type BstProgram, bstLoadState, openBst } from './bstProgram';
import { bstSteps } from './bstSteps';
import bst from './bst.c?session';

// c/bstProgram.ts, step 3 in docs/structs-compiler.md ("Opening the program"
// and "Running an operation"): bst.c opened once for the app, the code each
// operation shows, and run(), which restores the empty tree, inserts `values`
// and records the operation. Every run is checked against a session on the
// same bst.c driven directly: call('insert') for each value, then the
// operation, through bstSteps. Needs the instrumenter built first:
// `pnpm run instrumenter` from the repo root.

/** The page's code before step 3, from the hand-written BST and the traversals' snippets. */
const PAGE_CODE: Record<BstOperation, string> = {
  insert: insertCodeSnippet,
  delete: deleteCodeSnippet,
  rotate_left: rotateLeftCodeSnippet,
  rotate_right: rotateRightCodeSnippet,
  inorder_traversal: inorderTraversalCodeSnippet,
  preorder_traversal: preorderTraversalCodeSnippet,
  postorder_traversal: postorderTraversalCodeSnippet,
};

const OPERATIONS = Object.keys(PAGE_CODE) as BstOperation[];

const describeCall = (operation: string, values: number[], args: number[]) =>
  `run('${operation}', [${values}]${args.map((a) => `, ${a}`).join('')})`;

/** Sessions on bst.c with `values` inserted by call, kept by values, and a snapshot of each tree. */
const built = new Map<string, Promise<{ session: Session; tree: SessionSnapshot }>>();

const builtWith = (what: string, values: number[]) => {
  const key = values.join(',');
  if (!built.has(key)) {
    built.set(
      key,
      sessionWith(what, bst, 'insert', values).then((session) => ({
        session,
        tree: session.snapshot(),
      }))
    );
  }
  return built.get(key)!;
};

/** What a session on bst.c gives for the same thing: inserts by call, then the operation, through bstSteps. */
const direct = async (operation: BstOperation, values: number[], args: number[]) => {
  const what = `a session on bst.c driven directly for ${describeCall(operation, values, args)}`;
  const { session, tree } = await builtWith(what, values);
  session.restore(tree);
  const run = session.call(operation, ...args);
  expect(run.end, `${what}: ${operation}(${args}) (${describeRun(run)})`).toEqual({
    returned: true,
  });
  return bstSteps(run, operationOf(session, operation), treeOf(session));
};

let program: BstProgram;

const expectLikeDirect = async (operation: BstOperation, values: number[], args: number[]) => {
  const call = describeCall(operation, values, args);
  const got = program.run(operation, values, ...args);
  const want = await direct(operation, values, args);
  expect(
    got,
    `program.${call}: the steps, node keys included, against a session on bst.c driven directly through bstSteps.\nExpected (line | nodes | edges):\n${describeSteps(want.map(written))}\nActual:\n${describeSteps(got.map(written))}`
  ).toEqual(want);
  return got;
};

beforeAll(async () => {
  program = await openBst();
});

describe('opening bst.c', () => {
  it('openBst resolves to the open program, and bstLoadState() is open with it', async () => {
    const state = bstLoadState();
    expect(state.status, 'bstLoadState() once openBst() has resolved: status').toBe('open');
    expect(
      state.status === 'open' && state.program,
      'bstLoadState().program, the program openBst() resolved to'
    ).toBe(program);
  });

  it('opens bst.c once for the app: openBst gives the same program every time', async () => {
    expect(await openBst(), 'openBst() called again: the same program object').toBe(program);
  });
});

describe('program.code', () => {
  it.each(OPERATIONS)('code(%s) is the page’s code for it, exactly', (operation) => {
    expect(
      program.code(operation),
      `program.code('${operation}'), against the page's snippet before step 3, every character`
    ).toBe(PAGE_CODE[operation]);
  });
});

/** The page's recordings, as calls to run. Rotations the page refuses crash in bst.c. */
const RUNS = RECORDINGS.map(({ name, case: { data, operation }, played }) => ({
  name,
  data,
  operation: FUNCTIONS[operation.command] as BstOperation,
  args: operation.args,
  pageSteps: played.steps.length,
  crashes: operation.command.startsWith('rotate') && played.steps.length === 0,
}));

describe('program.run', () => {
  it('has a case for every operation, and rotations that crash', () => {
    expect(
      [...new Set(RUNS.filter((r) => !r.crashes).map((r) => r.operation))].sort(),
      'the page recordings used here: operations that return'
    ).toEqual([...OPERATIONS].sort());
    expect(
      RUNS.filter((r) => r.crashes).length,
      'the page recordings used here: rotations the page refuses'
    ).toBeGreaterThan(0);
  });

  it.each(RUNS.filter((r) => !r.crashes))(
    '$name: the same steps as a session driven directly',
    async ({ name, data, operation, args, pageSteps }) => {
      const steps = await expectLikeDirect(operation, data, args);
      expect(
        steps.length,
        `${name}: program.${describeCall(operation, data, args)}: how many steps, against the page's recording`
      ).toBe(pageSteps);
    }
  );

  it.each(RUNS.filter((r) => r.crashes))(
    '$name: an operation that doesn’t return throws, naming it and how it ended',
    async ({ data, operation, args }) => {
      const call = describeCall(operation, data, args);
      expect(
        () => program.run(operation, data, ...args),
        `program.${call}: bst.c reads through NULL, so run throws naming ${operation}`
      ).toThrow(operation);
      expect(
        () => program.run(operation, data, ...args),
        `program.${call}: the error says how it ended (crashed)`
      ).toThrow(/crash/i);
      await expectLikeDirect('preorder_traversal', data, []);
    }
  );

  it('runs on the empty tree when values is empty', async () => {
    const inserted = await expectLikeDirect('insert', [], [5]);
    expect(
      inserted.at(-1)?.nodes.map((node) => node.value),
      "program.run('insert', [], 5): the tree on its last step"
    ).toEqual([5]);
    await expectLikeDirect('delete', [], [5]);
    await expectLikeDirect('inorder_traversal', [], []);
    await expectLikeDirect('postorder_traversal', [], []);
  });

  it('runs each call on its own tree: earlier calls change nothing', async () => {
    const values = [50, 30, 70, 20, 40, 60, 80];
    const first = program.run('delete', values, 50);
    program.run('insert', values, 45);
    program.run('rotate_left', values, 30);
    program.run('delete', [9, 3, 12], 9);
    expect(() => program.run('rotate_right', [1], 1), 'rotate_right on [1]').toThrow();
    expect(
      program.run('delete', values, 50),
      `program.${describeCall('delete', values, [50])} after an insert, a rotation, a delete on another tree and a crash: the same steps as the first time`
    ).toEqual(first);
    await expectLikeDirect('delete', values, [50]);
    await expectLikeDirect('inorder_traversal', values, []);
  });

  it('runs on a chain of 99 values inserted in sorted order', async () => {
    const values = Array.from({ length: 99 }, (_, i) => i + 1);
    const inserted = await expectLikeDirect('insert', values, [100]);
    expect(
      inserted.at(-1)?.nodes.map((node) => node.value),
      "program.run('insert', [1, ..., 99], 100): the tree on its last step, by column"
    ).toEqual([...values, 100]);
    await expectLikeDirect('delete', values, [50]);
    await expectLikeDirect('preorder_traversal', values, []);
  }, 120_000);
});
