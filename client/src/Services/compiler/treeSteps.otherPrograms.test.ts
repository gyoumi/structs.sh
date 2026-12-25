import { describe, expect, it } from 'vitest';
import bst from '../../visualiser-src/binary-search-tree-visualiser/c/bst.c?session';
import oddOps from './fixtures/odd_ops.c?session';
import {
  describeRun,
  describeSteps,
  sessionWith,
  stepsFor,
  type WrittenStep,
} from './__tests__/treeStepsTestKit';

// treeSteps on C written in ordinary ways that bst.c isn't. The operations are
// in ./fixtures/odd_ops.c, and each expected step was worked out by hand from
// the rules in docs/structs-compiler.md, section 6. Lines are the operation's
// own, from 1.

const at = (line: number, nodes: string, edges = ''): WrittenStep => ({ line, nodes, edges });

type Case = {
  behaviour: string;
  data: number[];
  fn: string;
  args: number[];
  expected: WrittenStep[];
};

const CASES: Case[] = [
  {
    behaviour: 'a missing child whose call returns a value on its `if` line has no step',
    data: [50, 30],
    fn: 'delete_leaf',
    args: [15],
    expected: [
      at(3, '30@0,1 50[outline]@1,0', '50→30'),
      at(4, '30@0,1 50[outline]@1,0', '50→30[lit]'),
      at(3, '30[outline]@0,1 50[outline]@1,0', '50→30[lit]'),
      at(2, '30@0,1 50@1,0', '50→30'),
    ],
  },
  {
    behaviour: 'an empty tree has one step, on the `if` line that returns',
    data: [],
    fn: 'delete_leaf',
    args: [15],
    expected: [at(2, '')],
  },
  {
    behaviour: 'a node a helper frees goes on the line that called the helper',
    data: [50, 30],
    fn: 'delete_leaf',
    args: [30],
    expected: [
      at(3, '30@0,1 50[outline]@1,0', '50→30'),
      at(4, '30@0,1 50[outline]@1,0', '50→30[lit]'),
      at(5, '30[lit]@0,1 50[outline]@1,0', '50→30[lit]'),
      at(8, '50[outline]@1,0'),
      at(9, '50@0,0'),
    ],
  },
  {
    behaviour:
      'the wanted value is the first of two arguments, though the annotation calls it `target` and the C `key`',
    data: [50, 30, 70],
    fn: 'find_between',
    args: [30, 70],
    expected: [
      at(4, '30@0,1 50[outline]@1,0 70@2,1', '50→30 50→70'),
      at(5, '30@0,1 50[outline]@1,0 70@2,1', '50→30[lit] 50→70'),
      at(6, '30[red]@0,1 50[outline]@1,0 70@2,1', '50→30[lit] 50→70'),
      at(6, '30@0,1 50@1,0 70@2,1', '50→30 50→70'),
    ],
  },
  {
    behaviour:
      'looking at a missing left child lights nothing, though the right one is filled later',
    data: [50],
    fn: 'fill_right_after_left',
    args: [70],
    expected: [
      at(2, '50[outline]@0,0'),
      at(8, '50[outline]@0,0', '50→↘[lit]'),
      at(5, '50[outline]@0,0 70[lit]@1,1', '50→70[lit]'),
      at(9, '50@0,0 70@1,1', '50→70'),
    ],
  },
  {
    behaviour: 'the walk to a missing child shows when its node gets an address freed earlier',
    data: [50, 20],
    fn: 'replace_left',
    args: [85],
    expected: [
      at(4, '20@0,1 50[outline]@1,0', '50→20'),
      at(5, '50[outline]@1,0'),
      at(6, '50[outline]@1,0'),
      at(7, '50[outline]@1,0', '50→↘[lit]'),
      at(3, '50[outline]@0,0 85[lit]@1,1', '50→85[lit]'),
      at(9, '50@0,0 85@1,1', '50→85'),
    ],
  },
  {
    behaviour: 'an edge lit from a freed node isn’t lit for a new node at the same address',
    data: [50, 30, 20],
    fn: 'swap_out',
    args: [40],
    expected: [
      at(2, '20@0,2 30@1,1 50[outline]@2,0', '30→20 50→30'),
      at(4, '20@0,2 30@1,1 50[outline]@2,0', '30→20 50→30[lit]'),
      at(2, '20@0,2 30[outline]@1,1 50[outline]@2,0', '30→20 50→30[lit]'),
      at(4, '20@0,2 30[outline]@1,1 50[outline]@2,0', '30→20[lit] 50→30[lit]'),
      at(2, '20[outline]@0,2 30[outline]@1,1 50[outline]@2,0', '30→20[lit] 50→30[lit]'),
      at(8, '20[outline]@0,2 50[outline]@2,0', '50→·1,1[lit]'),
      at(9, '20[outline]@0,2 40[lit]@1,1 50[outline]@2,0', '40→20 50→40[lit]'),
      at(10, '20[outline]@0,2 40[lit]@1,1 50[outline]@2,0', '40→20 50→40[lit]'),
      at(11, '20@0,2 40@1,1 50@2,0', '40→20 50→40'),
    ],
  },
];

describe('treeSteps on other ways of writing C', () => {
  it.each(CASES)('$fn($args): $behaviour', async ({ behaviour, data, fn, args, expected }) => {
    const session = await sessionWith('odd_ops.c', oddOps, 'insert', data);
    const { run, written } = stepsFor(session, fn, ...args);
    expect(
      written,
      [
        `odd_ops.c ${fn}(${args}) on [${data}]: ${behaviour}`,
        `Expected:\n${describeSteps(expected)}`,
        `Actual:\n${describeSteps(written)}`,
        `The run: ${describeRun(run)}`,
      ].join('\n')
    ).toEqual(expected);
  });

  it('show_all(): a helper that prints counts for the line that called it', async () => {
    const data = [50, 30, 70];
    const inBst = stepsFor(await sessionWith('bst.c', bst, 'insert', data), 'inorder_traversal');
    const session = await sessionWith('odd_ops.c', oddOps, 'insert', data);
    const { written } = stepsFor(session, 'show_all');
    expect(
      written,
      [
        `odd_ops.c show_all() on [${data}], which prints through show(): the same steps as bst.c's inorder_traversal(), which prints itself`,
        `Expected (bst.c):\n${describeSteps(inBst.written)}`,
        `Actual:\n${describeSteps(written)}`,
      ].join('\n')
    ).toEqual(inBst.written);
  });

  it.each([
    { fn: 'walk_left_with_comments', says: 'comments that say return' },
    {
      fn: 'walk_left_block_comment',
      says: 'a block comment from the `if` line that says `return node->left */` before the bare `return;`',
    },
    { fn: 'walk_left_printing', says: 'a string that says return' },
  ])('$fn(): $says don’t make a line return', async ({ fn, says }) => {
    const data = [50, 30];
    const walk = async (name: string) =>
      stepsFor(await sessionWith('odd_ops.c', oddOps, 'insert', data), name);
    const plain = await walk('walk_left');
    const { run, written } = await walk(fn);
    expect(
      written,
      [
        `odd_ops.c ${fn}() on [${data}], walk_left() with ${says}: the same steps`,
        `Expected (walk_left()):\n${describeSteps(plain.written)}`,
        `Actual:\n${describeSteps(written)}`,
        `The run: ${describeRun(run)}`,
      ].join('\n')
    ).toEqual(plain.written);
  });

  it('walk_left_line_comment_continued(): a `//` comment a backslash continues onto a line with `/*` hides neither the `return;` nor the call after it', async () => {
    // odd_ops.c: 2 if (node == NULL) // stop \   3 here /* is no block comment
    //            4 return;   5 walk_left_line_comment_continued(node->left);
    // walk_left() is the same with `return;` on line 3 and the call on line 4.
    const data = [50, 30];
    const walk = async (name: string) =>
      stepsFor(await sessionWith('odd_ops.c', oddOps, 'insert', data), name);
    const plain = await walk('walk_left');
    const expected = plain.written.map((step) => ({
      ...step,
      line: step.line !== null && step.line >= 3 ? step.line + 1 : step.line,
    }));
    const { run, written } = await walk('walk_left_line_comment_continued');
    expect(
      written,
      [
        `odd_ops.c walk_left_line_comment_continued() on [${data}]: walk_left()'s steps, with lines 3 and on one further down, since the comment takes line 3`,
        `Expected (walk_left(), lines moved):\n${describeSteps(expected)}`,
        `Actual:\n${describeSteps(written)}`,
        `The run: ${describeRun(run)}`,
      ].join('\n')
    ).toEqual(expected);
  });

  it('note_then_rotate(): a node isn’t picked out to move when its links change only after the call recurses', async () => {
    const data = [50, 70, 60, 80];
    const session = await sessionWith('odd_ops.c', oddOps, 'insert', data);
    const { run, written } = stepsFor(session, 'note_then_rotate');
    expect(
      written.filter(({ edges }) => edges.includes('80→70')).length,
      `odd_ops.c note_then_rotate() on [${data}]: steps with 80 above 70, as it does rotate (${describeRun(run)})`
    ).toBeGreaterThan(0);
    expect(
      written.filter(({ nodes }) => nodes.includes('[lit]')),
      `odd_ops.c note_then_rotate() on [${data}]: steps with a lit node; new_root gets 80 before the call recurses, and 80's links change after:\n${describeSteps(written)}`
    ).toEqual([]);
  });
});
