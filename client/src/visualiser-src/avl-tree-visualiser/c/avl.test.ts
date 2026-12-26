import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  type AvlInMemory,
  buildAvl,
  describeOp,
  readAvl,
} from '@/Services/compiler/__tests__/avlTree';
import {
  AVL_RECORDINGS,
  describeRecording,
  type PageOperation,
} from '@/Services/compiler/__tests__/avlRecordings';
import { fixture, FUNCTIONS } from '@/Services/compiler/__tests__/pageRecordings';
import { describeRun, operationOf } from '@/Services/compiler/__tests__/treeStepsTestKit';
import { openSession, type Session, type SessionSnapshot } from '@/Services/debugger/wasm/session';
import {
  type AvlOp,
  heightOf,
  inorderOf,
  postorderOf,
  preorderOf,
  randomAvlCases,
} from '@/test/avlCases';
import { createRng, shapeOf } from '@/test/bstStepCases';
import avl from './avl.c?session';

// The real avl.c, compiled by the `?session` import (step 7a, "avl.c, and its
// steps" in docs/structs-compiler.md, section 20). Needs the instrumenter
// built first: `pnpm run instrumenter` from the repo root.

const PAGE_CODE: Record<string, { code: string[] }> = JSON.parse(
  readFileSync(fixture('visualiser-code/avl-trees.json'), 'utf8')
).operations;

const OPERATIONS = [
  { command: 'insert', function: 'insert', arguments: ['int value'] },
  { command: 'delete', function: 'delete', arguments: ['int value'] },
  { command: 'inorderTraversal', function: 'inorder_traversal', arguments: [] },
  { command: 'preorderTraversal', function: 'preorder_traversal', arguments: [] },
  { command: 'postorderTraversal', function: 'postorder_traversal', arguments: [] },
];

let session: Session;
let empty: SessionSnapshot;

beforeAll(() => {
  session = openSession(avl);
  empty = session.snapshot();
});

const startWith = (preorder: number[]) => buildAvl(session, empty, shapeOf(preorder));

const operate = ({ command, args }: PageOperation) => session.call(FUNCTIONS[command], ...args);

/** Everything wrong with the tree after `op`, given the one before it. Empty when all is well. */
const problemsAfter = ({ command, value }: AvlOp, before: AvlInMemory, after: AvlInMemory) => {
  const problems = [...after.problems];
  const had = inorderOf(before.tree);
  const inTree = had.includes(value);
  const values = inorderOf(after.tree);
  const wanted =
    command === 'insert'
      ? [...had.filter((v) => v !== value), value].sort((a, b) => a - b)
      : had.filter((v) => v !== value);
  if (`${values}` !== `${wanted}`) {
    problems.push(`values in order: expected [${wanted}], actual [${values}]`);
  }
  if (inTree === (command === 'insert')) {
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      problems.push('it should change nothing, but the tree, or a node’s address, changed');
    }
    return problems;
  }
  const [old, now] = [before, after].map(({ keys }) => Object.values(keys));
  const [more, fewer] = command === 'insert' ? [now, old] : [old, now];
  const lost = fewer.filter((key) => !more.includes(key));
  if (more.length !== fewer.length + 1 || lost.length > 0) {
    problems.push(
      `it should ${command === 'insert' ? 'add' : 'free'} one node and keep the rest where they are: addresses before [${old}], after [${now}]`
    );
  }
  return problems;
};

describe('avl.c', () => {
  it('has the page’s five operations and declares its tree', () => {
    expect(
      session.visual.operations.map((op) => ({
        function: op.function,
        arguments: op.arguments.map((a) => `${a.type} ${a.name}`),
      })),
      'avl.c: its operations and their arguments, in the order the spec lists them'
    ).toEqual(OPERATIONS.map(({ command: _command, ...op }) => op));
    expect(session.visual.tree, 'avl.c: the tree it declares').toEqual({
      struct: 'struct node',
      value: 'value',
      left: 'left',
      right: 'right',
    });
  });

  // The three differences in section 20's table, and how many lines of each snippet have them.
  it.each([
    { command: 'insert', nulls: 1, heights: 1, balances: 1 },
    { command: 'delete', nulls: 3, heights: 1, balances: 0 },
    { command: 'inorderTraversal', nulls: 0, heights: 0, balances: 0 },
    { command: 'preorderTraversal', nulls: 0, heights: 0, balances: 0 },
    { command: 'postorderTraversal', nulls: 0, heights: 0, balances: 0 },
  ])('shows the page’s code for $command, but for the three differences', (c) => {
    const page = PAGE_CODE[c.command].code;
    const height = 'node->height = height(node);';
    const balance = 'int balance = height(node->left) - height(node->right);';
    expect(
      {
        nulls: page.filter((line) => /\bnull\b/.test(line)).length,
        heights: page.filter((line) => line === height).length,
        balances: page.filter((line) => line === balance).length,
      },
      `the page's recorded ${c.command} snippet: how many lines have each of the three differences`
    ).toEqual({ nulls: c.nulls, heights: c.heights, balances: c.balances });
    const expected = page.map((line) => {
      if (line === height) return 'update_height(node);';
      if (line === balance) return 'int balance = get_balance(node);';
      return line.replace(/\bnull\b/, 'NULL');
    });
    expect(
      operationOf(session, FUNCTIONS[c.command])
        .code.split('\n')
        .map((line) => line.trim()),
      `avl.c ${FUNCTIONS[c.command]}: its code, each line trimmed, against the page's with null → NULL, "${height}" → "update_height(node);" and "${balance}" → "int balance = get_balance(node);"`
    ).toEqual(expected);
  });
});

type Rotation = { shape: string; start: number[]; op: AvlOp; after: number[] };

const insert = (value: number): AvlOp => ({ command: 'insert', value });
const remove = (value: number): AvlOp => ({ command: 'delete', value });

/** Trees in preorder, worked out by hand. */
const ROTATIONS: Rotation[] = [
  { shape: 'insert, left left', start: [30, 20], op: insert(10), after: [20, 10, 30] },
  { shape: 'insert, right right', start: [10, 20], op: insert(30), after: [20, 10, 30] },
  { shape: 'insert, left right', start: [30, 10], op: insert(20), after: [20, 10, 30] },
  { shape: 'insert, right left', start: [10, 30], op: insert(20), after: [20, 10, 30] },
  {
    shape: 'insert, left left, moving an inner subtree',
    start: [40, 20, 10, 30, 50],
    op: insert(5),
    after: [20, 10, 5, 40, 30, 50],
  },
  {
    shape: 'insert, right right, moving an inner subtree',
    start: [20, 10, 40, 30, 50],
    op: insert(60),
    after: [40, 20, 10, 30, 50, 60],
  },
  {
    shape: 'insert, left right, where the new top has a left child',
    start: [50, 20, 10, 40, 60],
    op: insert(30),
    after: [40, 20, 10, 30, 50, 60],
  },
  {
    shape: 'insert, right left, where the new top has a right child',
    start: [20, 10, 50, 30, 60],
    op: insert(40),
    after: [30, 20, 10, 50, 40, 60],
  },
  {
    shape: 'insert, below the root',
    start: [50, 30, 20, 70, 60, 80],
    op: insert(10),
    after: [50, 20, 10, 30, 70, 60, 80],
  },
  { shape: 'delete, left left', start: [30, 20, 10, 40], op: remove(40), after: [20, 10, 30] },
  {
    shape: 'delete, left even',
    start: [30, 20, 10, 25, 40],
    op: remove(40),
    after: [20, 10, 30, 25],
  },
  { shape: 'delete, left right', start: [30, 10, 20, 40], op: remove(40), after: [20, 10, 30] },
  { shape: 'delete, right right', start: [20, 10, 30, 40], op: remove(10), after: [30, 20, 40] },
  {
    shape: 'delete, right even',
    start: [20, 10, 30, 25, 40],
    op: remove(10),
    after: [30, 20, 25, 40],
  },
  { shape: 'delete, right left', start: [20, 10, 40, 30], op: remove(10), after: [30, 20, 40] },
  {
    shape: 'delete, at two levels',
    start: [40, 25, 15, 10, 5, 20, 35, 30, 55, 50, 45, 60],
    op: remove(60),
    after: [25, 15, 10, 5, 20, 40, 35, 30, 50, 45, 55],
  },
  {
    shape: 'delete a node with two children, whose successor’s side then rotates',
    start: [50, 30, 20, 70, 60, 80, 90],
    op: remove(50),
    after: [60, 30, 20, 80, 70, 90],
  },
];

describe('avl.c’s rotations', () => {
  it.each(ROTATIONS)('$shape', ({ shape, start, op, after }) => {
    startWith(start);
    const before = readAvl(session);
    const call = `avl.c ${describeOp(op)} on [${start}] (preorder; ${shape})`;
    expect(preorderOf(before.tree), `${call}: the tree it starts from`).toEqual(start);
    const run = session.call(op.command, op.value);
    expect(run.end, `${call}: how it ended (${describeRun(run)})`).toEqual({ returned: true });
    const got = readAvl(session);
    expect(preorderOf(got.tree), `${call}: the tree after, in preorder`).toEqual(after);
    expect(
      problemsAfter(op, before, got),
      `${call}: problems with the tree after [${preorderOf(got.tree)}]`
    ).toEqual([]);
    expect(run.root, `${call}: run.root, the address of ${after[0]}`).toBe(got.keys[after[0]]);
  });
});

describe('avl.c on random runs of inserts and deletes', () => {
  // Growing runs insert more than they delete, and shrinking ones start with a full tree.
  const RUNS = Array.from({ length: 12 }, (_, i) => ({
    seed: 20261227 + i,
    kind: i % 2 === 0 ? 'growing' : 'shrinking',
    length: 40,
  }));

  it.each(RUNS)(
    'seed $seed, $kind: stays a valid AVL tree with the right values',
    ({ seed, kind, length }) => {
      const next = createRng(seed);
      next(1);
      next(1);
      const start = kind === 'growing' ? [] : Array.from({ length: 40 }, (_, i) => i + 1);
      session.restore(empty);
      start.forEach((value) => session.apply('insert', value));
      let before = readAvl(session);
      const done: string[] = [];
      const wrong: string[] = [...before.problems];
      Array.from({ length }).forEach(() => {
        if (wrong.length > 0) return;
        const inserts = next(10) < (kind === 'growing' ? 6 : 2);
        const op = { command: inserts ? 'insert' : 'delete', value: 1 + next(40) } as AvlOp;
        const run = session.call(op.command, op.value);
        done.push(describeOp(op));
        if (!('returned' in run.end)) wrong.push(`it ended with ${JSON.stringify(run.end)}`);
        const after = readAvl(session);
        const tree = `on [${preorderOf(before.tree)}] gave [${preorderOf(after.tree)}]`;
        problemsAfter(op, before, after).forEach((problem) =>
          wrong.push(`${describeOp(op)} ${tree}: ${problem}`)
        );
        before = after;
      });
      expect(
        wrong,
        `avl.c, seed ${seed}, starting from [${start}] inserted in order, then ${done.join(', ')}. What went wrong at the last one (order, balance, stored heights, values, freed nodes; trees in preorder)`
      ).toEqual([]);
    }
  );

  it('keeps 200 sorted inserts within an AVL tree’s height', () => {
    session.restore(empty);
    Array.from({ length: 200 }, (_, i) => i + 1).forEach((v) => session.apply('insert', v));
    const { tree, problems } = readAvl(session);
    expect(problems, 'avl.c after insert(1) to insert(200): problems with the tree').toEqual([]);
    expect(inorderOf(tree), 'avl.c after insert(1) to insert(200): the values, in order').toEqual(
      Array.from({ length: 200 }, (_, i) => i + 1)
    );
    // An AVL tree of height 11 has at least 232 nodes.
    expect(heightOf(tree), 'avl.c after insert(1) to insert(200): the height').toBeLessThanOrEqual(
      10
    );
  });
});

describe('avl.c’s traversals', () => {
  const TREES = [
    { name: 'an empty tree', tree: null },
    ...randomAvlCases(500, 20).map(({ label, tree }) => ({ name: label, tree })),
  ];
  it.each(TREES)('print $name in their order', ({ tree }) => {
    buildAvl(session, empty, tree);
    const printed = (name: string) => {
      const run = session.call(name);
      return run.outputBeforeFirstStep + run.steps.map((s) => s.output).join('');
    };
    const line = (values: number[]) => values.map((v) => `${v} `).join('');
    expect(
      ['preorder_traversal', 'inorder_traversal', 'postorder_traversal'].map(printed),
      `avl.c on [${preorderOf(tree)}] (preorder): what preorder, inorder and postorder_traversal() print`
    ).toEqual([line(preorderOf(tree)), line(inorderOf(tree)), line(postorderOf(tree))]);
  });
});

describe('avl.c against the page’s recordings', () => {
  it.each(AVL_RECORDINGS)('$name', (recording) => {
    const { data, before, operation } = recording.case;
    startWith(data);
    before.forEach(operate);
    const run = operate(operation);
    const call = `avl.c ${describeRecording(recording)}`;
    expect(run.end, `${call}: how it ended (${describeRun(run)})`).toEqual({ returned: true });
    const { tree, problems } = readAvl(session);
    expect(problems, `${call}: problems with the tree after`).toEqual([]);
    const places: string[] = [];
    const walk = (at: typeof tree, depth: number) => {
      if (at === null) return;
      walk(at.left, depth + 1);
      places.push(`${at.value}@${places.length},${depth}`);
      walk(at.right, depth + 1);
    };
    walk(tree, 0);
    expect(
      places.join(' '),
      `${call}: the tree after, as value@column,depth, against the page's recording once it ended`
    ).toBe(recording.played.ended.drawing.nodes);
  });
});
