import { describe, expect, it } from 'vitest';
import oddLists from './fixtures/odd_lists.c?session';
import twoLists from './fixtures/two_lists.c?session';
import {
  describeListSteps,
  type ListOp,
  listSessionWith,
  listStepsFor,
  type WrittenListStep,
} from './__tests__/listStepsTestKit';
import { describeRun } from './__tests__/treeStepsTestKit';

// listSteps' rules (section 15 of docs/structs-compiler.md) on what the
// re-check of step 5c found: a node of another list linked in (rule 1, "or
// links in one that already existed"), head set to NULL and back, the first
// node freed and a last one added in one operation ("if nodes that are still
// drawn go past that place on the row, it comes after them"), a `//` comment
// a backslash continues, and the same node compared on two lines. The
// programs are in ./fixtures. Each expected step was worked out by hand, in
// the recordings' notation (e2e/support/list-notation.ts): [accent] is lit,
// [danger] red, `·` an empty place on the row.

const at = (
  line: number,
  head: string,
  row: string,
  pointers = '',
  below = ''
): WrittenListStep => ({ line, head, row, below, pointers });

type Case = {
  behaviour: string;
  data: number[];
  /** Run first, each checked, after the list is built by append. */
  before?: ListOp[];
  fn: string;
  args: number[];
  expected: WrittenListStep[];
};

/** Runs the case and gives listSteps' steps, written and as they are, with a message saying what was run. */
const stepsOf = async (program: string, wasm: Uint8Array<ArrayBuffer>, c: Case) => {
  const session = await listSessionWith(program, wasm, c.data, { before: c.before ?? [] });
  const { run, steps, written } = listStepsFor(session, c.fn, c.args);
  const after = c.before?.length
    ? ` after ${c.before.map((b) => `${b.command}(${b.args})`).join(', ')}`
    : '';
  const what = `${program} ${c.fn}(${c.args}) on [${c.data}]${after}`;
  const message = [
    `${what}: ${c.behaviour}`,
    `Expected:\n${describeListSteps(c.expected)}`,
    `Actual:\n${describeListSteps(written)}`,
    `The run (function:line@depth): ${describeRun(run)}`,
  ].join('\n');
  return { what, steps, written, message };
};

const OTHER_7: ListOp[] = [{ command: 'push_other', args: [7] }];

// two_lists.c, with `other` holding one node, 7:
// take_other(list):      2 list->head = list->other;   3 list->other = NULL;
// other_to_front(list):  2 n = list->other;  3 list->other = NULL;
//                        4 n->next = list->head;  5 list->head = n;
// other_to_end(list):    2 n = list->other;  3 list->other = NULL;
//                        4 curr = list->head;  5 while (curr->next != NULL) {
//                        6     curr = curr->next;  8 curr->next = n;
describe('a node of another list linked in is drawn from the line that links it in', () => {
  it.each<Case>([
    {
      behaviour:
        'head, NULL, is set to the other list’s only node: 7 is lit on the row from line 2; line 3 only changes `other`',
      data: [],
      before: OTHER_7,
      fn: 'take_other',
      args: [],
      expected: [at(2, '→7', '7[accent]'), at(2, '→7', '7')],
    },
    {
      behaviour:
        'to the front: line 4 links 7, which isn’t drawn yet, so no step; line 5 links it in, lit below the row before 10',
      data: [10, 20],
      before: OTHER_7,
      fn: 'other_to_front',
      args: [],
      expected: [at(5, '→7', '10→20 20', '', 'gap 0: 7[accent]→10'), at(5, '→7', '7→10 10→20 20')],
    },
    {
      behaviour:
        'to the end: 7 is lit on the row after 20 from line 8, with a straight arrow to it',
      data: [10, 20],
      before: OTHER_7,
      fn: 'other_to_end',
      args: [],
      expected: [
        at(4, '→10', '10→20 20', 'curr@10'),
        at(6, '→10', '10→20 20', 'curr@20'),
        at(8, '→10', '10→20 20→7 7[accent]', 'curr@20'),
        at(8, '→10', '10→20 20→7 7'),
      ],
    },
  ])('$fn() on $data: $behaviour', async (c) => {
    const { written, message } = await stepsOf('two_lists.c', twoLists, c);
    expect(written, message).toEqual(c.expected);
  });
});

// odd_lists.c, head_null_and_back / head_null_and_next(list):
//   2 curr = list->head;   3 list->head = curr->next;   4 list->head = NULL;
//   5 list->head = curr;   (head_null_and_next: list->head = curr->next; again,
//                          then 6 list->head = curr;, so that 10 stays in the list)
describe('head set to NULL and then back', () => {
  it.each<Case>([
    {
      behaviour: 'head comes back to 10, place 0, so it is straight (→10), not curved',
      data: [10, 20],
      fn: 'head_null_and_back',
      args: [],
      expected: [
        at(2, '→10', '10→20 20', 'curr@10'),
        at(3, '⌒20', '10→20 20', 'curr@10'),
        at(4, 'hidden', '10→20 20', 'curr@10'),
        at(5, '→10', '10→20 20', 'curr@10'),
        at(5, '→10', '10→20 20'),
      ],
    },
    {
      behaviour:
        'head comes back to 20 on line 5, where it last pointed, curved over 10 as before; then straight back to 10 on line 6',
      data: [10, 20],
      fn: 'head_null_and_next',
      args: [],
      expected: [
        at(2, '→10', '10→20 20', 'curr@10'),
        at(3, '⌒20', '10→20 20', 'curr@10'),
        at(4, 'hidden', '10→20 20', 'curr@10'),
        at(5, '⌒20', '10→20 20', 'curr@10'),
        at(6, '→10', '10→20 20', 'curr@10'),
        at(6, '→10', '10→20 20'),
      ],
    },
  ])('$fn() on $data: $behaviour', async (c) => {
    const { written, message } = await stepsOf('odd_lists.c', oddLists, c);
    expect(written, message).toEqual(c.expected);
  });
});

// odd_lists.c, pop_then_append(value, list):
//   2 curr = list->head;  3 list->head = curr->next;  4 free(curr);
//   5 n = new_node(value);  6 if (list->head == NULL) {  7 list->head = n;  8 return;
//   10 curr = list->head;  11 while (curr->next != NULL) {  12 curr = curr->next;
//   14 curr->next = n;
// curr is lit on 10 from line 2, as 10 is freed later (rule 2). n points at a node
// that wasn't in the list before, so it has no pointer, though malloc may give 5
// the memory 10 had.
const POP_THEN_APPEND: Case[] = [
  {
    behaviour:
      '10 is freed from place 0 and 20 stays at place 1, so 5, the last node of the list after, goes on the row after 20, at place 2',
    data: [10, 20],
    fn: 'pop_then_append',
    args: [5],
    expected: [
      at(2, '→10', '10[accent]→20 20', 'curr@10'),
      at(3, '⌒20', '10[accent]→20 20', 'curr@10'),
      at(4, '⌒20', '· 20', 'curr@place 0'),
      at(5, '⌒20', '· 20 5[accent]', 'curr@place 0'),
      at(10, '⌒20', '· 20 5[accent]', 'curr@20'),
      at(14, '⌒20', '· 20→5 5[accent]', 'curr@20'),
      at(14, '→20', '20→5 5'),
    ],
  },
  {
    behaviour:
      'the list is empty once 10 is freed, so 5 goes on the row at place 0, and head points at it on line 7',
    data: [10],
    fn: 'pop_then_append',
    args: [5],
    expected: [
      at(2, '→10', '10[accent]', 'curr@10'),
      at(3, 'hidden', '10[accent]', 'curr@10'),
      at(4, 'hidden', '', 'curr@place 0'),
      at(5, 'hidden', '5[accent]', 'curr@5'),
      at(7, '→5', '5[accent]', 'curr@5'),
      at(8, '→5', '5'),
    ],
  },
];

describe('the first node freed and a last one added in one operation', () => {
  it.each(POP_THEN_APPEND)('$fn($args) on $data: $behaviour', async (c) => {
    const { written, message } = await stepsOf('odd_lists.c', oddLists, c);
    expect(written, message).toEqual(c.expected);
  });

  it.each(POP_THEN_APPEND)(
    '$fn($args) on $data: no two drawn nodes share a place in any step',
    async (c) => {
      const { what, steps, written } = await stepsOf('odd_lists.c', oddLists, c);
      const shared = steps.flatMap(({ line, nodes }, i) => {
        const places = nodes.map(({ at: where, place }) => `${where} ${place}`);
        return places
          .filter((p, k) => places.indexOf(p) !== k)
          .map((p) => `step ${i + 1} (line ${line}): two nodes at ${p}`);
      });
      expect(
        shared,
        `${what}: places held by two drawn nodes at once (\`a+b\` in the row below).\nSteps:\n${describeListSteps(written)}`
      ).toEqual([]);
    }
  );
});

// odd_lists.c, line_comment_continued(value, list):
//   2 curr = list->head;
//   3 int seen = 0; // this comment goes on \
//   4    curr = curr->next; /* and this is still it
//   5 if (curr->value == value) return 1;
//   6 return seen;
// Line 4 is part of the `//` comment, so its `/*` starts nothing and line 5 is code.
describe('a `//` comment continued by a backslash onto a line with `/*`', () => {
  it.each<Case>([
    {
      behaviour: 'line 5 still compares 10 (lit) and returns, so the last step is on line 5',
      data: [10, 20],
      fn: 'line_comment_continued',
      args: [10],
      expected: [
        at(2, '→10', '10→20 20', 'curr@10'),
        at(5, '→10', '10[accent]→20 20', 'curr@10'),
        at(5, '→10', '10→20 20'),
      ],
    },
    {
      behaviour: 'line 5 still compares 10 (red, not 99); the last step is on `return seen;`',
      data: [10],
      fn: 'line_comment_continued',
      args: [99],
      expected: [
        at(2, '→10', '10', 'curr@10'),
        at(5, '→10', '10[danger]', 'curr@10'),
        at(6, '→10', '10'),
      ],
    },
  ])('$fn($args) on $data: $behaviour', async (c) => {
    const { written, message } = await stepsOf('odd_lists.c', oddLists, c);
    expect(written, message).toEqual(c.expected);
  });
});

// odd_lists.c, compare_twice(value, list):
//   2 curr = list->head;  3 same = curr->value == value;  4 other = curr->value != value;
//   5 return same + other;
describe('the same node compared on two lines', () => {
  it.each<Case>([
    {
      behaviour: '10 is lit on line 3 and again on line 4: two steps that differ only in line',
      data: [10, 20],
      fn: 'compare_twice',
      args: [10],
      expected: [
        at(2, '→10', '10→20 20', 'curr@10'),
        at(3, '→10', '10[accent]→20 20', 'curr@10'),
        at(4, '→10', '10[accent]→20 20', 'curr@10'),
        at(5, '→10', '10→20 20'),
      ],
    },
    {
      behaviour: '10 is red on line 3 and again on line 4: two steps that differ only in line',
      data: [10, 20],
      fn: 'compare_twice',
      args: [20],
      expected: [
        at(2, '→10', '10→20 20', 'curr@10'),
        at(3, '→10', '10[danger]→20 20', 'curr@10'),
        at(4, '→10', '10[danger]→20 20', 'curr@10'),
        at(5, '→10', '10→20 20'),
      ],
    },
  ])('$fn($args) on $data: $behaviour', async (c) => {
    const { steps, written, message } = await stepsOf('odd_lists.c', oddLists, c);
    expect(written, message).toEqual(c.expected);
    const withoutLine = steps.map(({ line, ...rest }) => rest);
    expect(
      withoutLine[2],
      `${message}\nlistSteps' steps 2 and 3 (lines 3 and 4), apart from line, as ListSteps: the same drawing`
    ).toEqual(withoutLine[1]);
  });
});
