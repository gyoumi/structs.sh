import { describe, expect, it } from 'vitest';
import type { HeapEntry } from '../debugger/wasm/recording';
import { openSession, type OperationRun } from '../debugger/wasm/session';
import bst from '../../visualiser-src/binary-search-tree-visualiser/c/bst.c?session';
import noted from './fixtures/noted_bst.c?session';
import oddOps from './fixtures/odd_ops.c?session';
import renamed from './fixtures/renamed_bst.c?session';
import { type TreeStep, treeSteps } from './treeSteps';
import {
  describeRun,
  describeSteps,
  operationOf,
  sessionWith,
  stepsFor,
  treeOf,
} from './__tests__/treeStepsTestKit';

// treeSteps (step 2a, "From a run to the steps the page shows" in
// docs/structs-compiler.md) on what the page's recordings can't show. The
// programs are in ./fixtures, each with a comment saying what it's for.

const FULL_7 = [50, 30, 20, 40, 70, 60, 80];

/** bst.c's steps for `fn(...args)` on a tree built from `data`, written out. */
const bstSteps = async (data: number[], fn: string, ...args: number[]) =>
  stepsFor(await sessionWith(`bst.c [${data}]`, bst, 'insert', data), fn, ...args);

describe('treeSteps assumes no names', () => {
  // renamed_bst.c: plant is insert, uproot is delete, spin_left is
  // rotate_left; Leaf (struct leaf) is struct node, with key, lo and hi for
  // value, left and right; here and wanted are node and value; top is new_root.
  it.each([
    { what: 'an insert that creates a node', bstFn: 'insert', fn: 'plant', value: 15 },
    { what: 'a delete with two children', bstFn: 'delete', fn: 'uproot', value: 50 },
    { what: 'a rotation', bstFn: 'rotate_left', fn: 'spin_left', value: 30 },
  ])('$what gives bst.c’s steps in a program with other names', async (c) => {
    const expected = await bstSteps(FULL_7, c.bstFn, c.value);
    const session = await sessionWith('renamed_bst.c', renamed, 'plant', FULL_7);
    const actual = stepsFor(session, c.fn, c.value);
    expect(
      expected.written.length,
      `bst.c ${c.bstFn}(${c.value}) on [${FULL_7}]: it has steps to compare with`
    ).toBeGreaterThan(0);
    expect(
      actual.written,
      [
        `renamed_bst.c ${c.fn}(${c.value}) on [${FULL_7}]: the same steps as bst.c's ${c.bstFn}(${c.value}), by line, values, tones and places`,
        `Expected (bst.c):\n${describeSteps(expected.written)}`,
        `Actual (renamed_bst.c):\n${describeSteps(actual.written)}`,
        `The run: ${describeRun(actual.run)}`,
      ].join('\n')
    ).toEqual(expected.written);
  });
});

describe('treeSteps ignores other structs on the heap', () => {
  // noted_bst.c: each node points to a struct note with fields value, left
  // and right, as a node has.
  it.each([
    { what: 'insert(15)', fn: 'insert', args: [15] },
    { what: 'inorder_traversal()', fn: 'inorder_traversal', args: [] },
  ])('$what gives bst.c’s steps when each node has a note', async (c) => {
    const expected = await bstSteps(FULL_7, c.fn, ...c.args);
    const session = await sessionWith('noted_bst.c', noted, 'insert', FULL_7);
    const actual = stepsFor(session, c.fn, ...c.args);
    const notes = Object.values(actual.run.steps[0]?.heap ?? {}).filter(
      (entry) => entry.typeName === 'struct note'
    );
    expect(
      notes.length,
      `noted_bst.c ${c.what} on [${FULL_7}]: struct notes on the first step's heap, one per node`
    ).toBe(FULL_7.length);
    expect(
      actual.written,
      [
        `noted_bst.c ${c.what} on [${FULL_7}]: the same steps as bst.c's, the notes not drawn`,
        `Expected (bst.c):\n${describeSteps(expected.written)}`,
        `Actual (noted_bst.c):\n${describeSteps(actual.written)}`,
      ].join('\n')
    ).toEqual(expected.written);
  });
});

describe('treeSteps for a run that didn’t return', () => {
  it('gives no steps when the operation crashes after creating a node', async () => {
    const session = await sessionWith('odd_ops.c', oddOps, 'insert', FULL_7);
    const { run, steps } = stepsFor(session, 'insert_then_crash', 15);
    expect(
      'crashed' in run.end && run.steps.length > 0,
      `odd_ops.c insert_then_crash(15) on [${FULL_7}]: crashed, with steps recorded (${describeRun(run)})`
    ).toBe(true);
    expect(steps, 'odd_ops.c insert_then_crash(15): treeSteps for a crashed run').toEqual([]);
  });

  it('gives no steps when the operation is stopped by the statement limit', async () => {
    const session = await openSession(oddOps, { statementLimit: 1000 });
    expect(session.call('insert', 50).end, 'odd_ops.c: insert(50) on an empty tree').toEqual({
      returned: true,
    });
    const { run, steps } = stepsFor(session, 'spin', 7);
    expect(
      run.end,
      `odd_ops.c spin(7) on [50], with a limit of 1000 statements (${describeRun(run)})`
    ).toEqual({ stepLimit: 1000 });
    expect(run.steps.length, 'odd_ops.c spin(7): steps recorded before the limit').toBeGreaterThan(
      0
    );
    expect(steps, 'odd_ops.c spin(7): treeSteps for a run the limit stopped').toEqual([]);
  });
});

describe('treeSteps’ keys', () => {
  /** The value of the tree's node at `key` on `heap`, or undefined if it isn't one. */
  const valueAt = (heap: Record<string, HeapEntry>, key: string) => {
    const entry = heap[key];
    return entry?.typeName === 'struct node' ? entry.value.value.value : undefined;
  };

  it.each([
    { fn: 'insert', value: 15 },
    { fn: 'delete', value: 50 },
    { fn: 'delete', value: 30 },
    { fn: 'rotate_left', value: 50 },
  ])('are the heap’s, in every step of bst.c $fn($value)', async (c) => {
    const { run, steps } = await bstSteps(FULL_7, c.fn, c.value);
    const call = `bst.c ${c.fn}(${c.value}) on [${FULL_7}]`;
    expect(steps.length, `${call}: has steps (${describeRun(run)})`).toBeGreaterThan(0);
    const [first, last] = [run.steps[0], run.steps[run.steps.length - 1]];
    const keyOfValue = new Map<number, string>();

    steps.forEach((step, i) => {
      const at = `${call}, step ${i + 1} of ${steps.length} (line ${step.line})`;
      step.nodes.forEach((node) => {
        expect(
          valueAt(first.heap, node.key) ?? valueAt(last.heap, node.key),
          `${at}: node ${node.value} has key ${node.key}; the value at that key in the run's first or last step's heap`
        ).toBe(node.value);
        expect(
          keyOfValue.get(node.value) ?? node.key,
          `${at}: node ${node.value}'s key, against the key it had in an earlier step`
        ).toBe(node.key);
        keyOfValue.set(node.value, node.key);
      });
      const drawn = new Set(step.nodes.map((node) => node.key));
      step.edges.forEach((edge) => {
        expect(
          drawn.has(edge.from),
          `${at}: the ${edge.side} edge from ${edge.from} starts at a drawn node (drawn: ${[...drawn]})`
        ).toBe(true);
        if (edge.end.at === 'node') {
          expect(
            drawn.has(edge.end.key),
            `${at}: the ${edge.side} edge from ${edge.from} ends at a drawn node, ${edge.end.key} (drawn: ${[...drawn]})`
          ).toBe(true);
        }
      });
    });

    const end = steps[steps.length - 1];
    expect(
      end.nodes.find((node) => node.depth === 0)?.key ?? null,
      `${call}: the last step's root, against run.root`
    ).toBe(run.root);
    const links = end.nodes.flatMap(({ key }) =>
      (['left', 'right'] as const).flatMap((side) => {
        const child = last.heap[key].value[side].value;
        return child === '0x0' ? [] : [`${key} ${side} → ${child}`];
      })
    );
    expect(
      end.edges.map((e) => `${e.from} ${e.side} → ${e.end.at === 'node' ? e.end.key : e.end.at}`),
      `${call}: the last step's edges as parent key, side and child key, against the links in the last run step's heap`
    ).toEqual(links);
  });
});

describe('treeSteps is pure', () => {
  const deepFreeze = <T>(value: T): T => {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.freeze(value);
      Object.values(value).forEach(deepFreeze);
    }
    return value;
  };

  it.each([
    { fn: 'insert', value: 15 },
    { fn: 'delete', value: 50 },
  ])('gives the same steps twice and changes nothing, for bst.c $fn($value)', async (c) => {
    const session = await sessionWith(`bst.c [${FULL_7}]`, bst, 'insert', FULL_7);
    const operation = operationOf(session, c.fn);
    const tree = treeOf(session);
    const run: OperationRun = session.call(c.fn, c.value);
    const copies = structuredClone({ run, operation, tree });
    const call = `bst.c ${c.fn}(${c.value}) on [${FULL_7}]`;

    let firstCall: TreeStep[] = [];
    expect(() => {
      firstCall = treeSteps(deepFreeze(run), deepFreeze(operation), deepFreeze(tree));
    }, `${call}: treeSteps on a frozen run, operation and tree (it throws if it writes to them)`).not.toThrow();
    expect(firstCall.length, `${call}: has steps`).toBeGreaterThan(0);
    expect(
      treeSteps(run, operation, tree),
      `${call}: treeSteps called again on the same run`
    ).toEqual(firstCall);
    expect(
      { run, operation, tree },
      `${call}: the run, operation and tree after treeSteps, against copies made before`
    ).toEqual(copies);
  });
});

describe('treeSteps’ wanted value', () => {
  // walk_left and walk_left_to(target) in odd_ops.c are the same walk, but
  // only walk_left_to takes an argument. Neither changes the tree.
  it('marks the node holding the argument, and only for an operation with one', async () => {
    const walks = async (fn: string, ...args: number[]) =>
      stepsFor(await sessionWith('odd_ops.c', oddOps, 'insert', FULL_7), fn, ...args).written;
    const plain = await walks('walk_left');
    const to30 = await walks('walk_left_to', 30);
    const to25 = await walks('walk_left_to', 25);

    expect(plain.length, `odd_ops.c walk_left() on [${FULL_7}]: has steps`).toBeGreaterThan(0);
    expect(
      plain.filter((step) => /\[(lit|red)\]@/.test(step.nodes)),
      `odd_ops.c walk_left() on [${FULL_7}]: steps with a lit or red node, as it has no argument to look for:\n${describeSteps(plain)}`
    ).toEqual([]);
    expect(
      to30,
      [
        `odd_ops.c walk_left_to(30) on [${FULL_7}]: walk_left()'s steps, but 30 red where it is entered (it holds the wanted value, and the tree doesn't change)`,
        `walk_left():\n${describeSteps(plain)}`,
        `walk_left_to(30):\n${describeSteps(to30)}`,
      ].join('\n')
    ).toEqual(
      plain.map((step) => ({ ...step, nodes: step.nodes.replace('30[outline]@', '30[red]@') }))
    );
    expect(
      to25,
      `odd_ops.c walk_left_to(25) on [${FULL_7}]: walk_left()'s steps, as no node holds 25:\n${describeSteps(to25)}`
    ).toEqual(plain);
  });
});

describe('treeSteps for other runs', () => {
  it('gives no step or line to what a call does after it recurses', async () => {
    const walks = async (fn: string) =>
      stepsFor(await sessionWith('odd_ops.c', oddOps, 'insert', FULL_7), fn);
    const { written: plain } = await walks('walk_left');
    const { written: adding, run } = await walks('walk_left_and_add');
    expect(plain.length, `odd_ops.c walk_left() on [${FULL_7}]: has steps`).toBeGreaterThan(0);
    expect(
      adding,
      [
        `odd_ops.c walk_left_and_add() on [${FULL_7}]: walk_left()'s steps and lines, though each call runs one more line on its way back up`,
        `walk_left():\n${describeSteps(plain)}`,
        `walk_left_and_add():\n${describeSteps(adding)}`,
        `The run: ${describeRun(run)}`,
      ].join('\n')
    ).toEqual(plain);
  });

  it('gives no steps for a run with no stops', async () => {
    const session = await sessionWith('odd_ops.c', oddOps, 'insert', FULL_7);
    const { run, written } = stepsFor(session, 'nothing');
    expect(
      written,
      `odd_ops.c nothing() on [${FULL_7}], whose body is only \`}\` (${describeRun(run)}):\n${describeSteps(written)}`
    ).toEqual([]);
  });

  it('draws a node a loop creates, and ends on the tree after', async () => {
    const session = await sessionWith('odd_ops.c', oddOps, 'insert', FULL_7);
    const { run, written } = stepsFor(session, 'insert_loop', 15);
    const { written: recursive } = await bstSteps(FULL_7, 'insert', 15);
    const call = `odd_ops.c insert_loop(15) on [${FULL_7}] (${describeRun(run)})`;
    expect(
      written.some((step) => /(^| )15\[lit\]@0,3( |$)/.test(step.nodes)),
      `${call}: a step draws the new node 15 lit, at its place after the insert:\n${describeSteps(written)}`
    ).toBe(true);
    const [end, recursiveEnd] = [written.at(-1), recursive.at(-1)];
    expect(
      end && { nodes: end.nodes, edges: end.edges },
      `${call}: the last step, against bst.c insert(15)'s last step, the tree after, all plain`
    ).toEqual(recursiveEnd && { nodes: recursiveEnd.nodes, edges: recursiveEnd.edges });
  });
});
