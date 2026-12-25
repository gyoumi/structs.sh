import { describe, expect, it } from 'vitest';
import oddLists from './fixtures/odd_lists.c?session';
import twoLists from './fixtures/two_lists.c?session';
import {
  describeListSteps,
  listSessionWith,
  listStepsFor,
  type WrittenListStep,
} from './__tests__/listStepsTestKit';
import { describeRun } from './__tests__/treeStepsTestKit';

// listSteps' rules (section 15 of docs/structs-compiler.md) on what the review
// of step 5c found: the first argument when the first statement declares a
// variable, a node made inline, comments over several lines, and a root that
// also points to a second list. The programs are in ./fixtures. Each expected
// step was worked out by hand, in the recordings' notation
// (e2e/support/list-notation.ts): [accent] is lit, [danger] red.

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
  before?: { command: string; args: number[] }[];
  fn: string;
  args: number[];
  expected: WrittenListStep[];
};

/** Runs the case and gives listSteps' written steps, with a message saying what was run and what came out. */
const stepsOf = async (program: string, wasm: Uint8Array<ArrayBuffer>, c: Case) => {
  const session = await listSessionWith(program, wasm, c.data, { before: c.before ?? [] });
  const { run, written } = listStepsFor(session, c.fn, c.args);
  const after = c.before?.length
    ? ` after ${c.before.map((b) => `${b.command}(${b.args})`).join(', ')}`
    : '';
  const message = [
    `${program} ${c.fn}(${c.args}) on [${c.data}]${after}: ${c.behaviour}`,
    `Expected:\n${describeListSteps(c.expected)}`,
    `Actual:\n${describeListSteps(written)}`,
    `The run (function:line@depth): ${describeRun(run)}`,
  ].join('\n');
  return { written, message };
};

// find_for(value, list) and find_for_root_first(list, value):
//   2 for (struct node *curr = list->head; curr != NULL; curr = curr->next) {
//   3     if (curr->value == value) return 1;
//   5 return 0;
// The first step's variables start with curr, so only run.arguments says what value is.
const FOR_LOOP: Case[] = ['find_for', 'find_for_root_first'].flatMap((fn) => [
  {
    behaviour: `${fn === 'find_for' ? 'list last' : 'list first'}: the compared node holding the first argument is lit, the one before red; the last step is on \`return 1;\``,
    data: [10, 20, 30],
    fn,
    args: [20],
    expected: [
      at(2, '→10', '10→20 20→30 30', 'curr@10'),
      at(3, '→10', '10[danger]→20 20→30 30', 'curr@10'),
      at(2, '→10', '10[danger]→20 20→30 30', 'curr@20'),
      at(3, '→10', '10[danger]→20 20[accent]→30 30', 'curr@20'),
      at(3, '→10', '10→20 20→30 30'),
    ],
  },
  {
    behaviour: `${fn === 'find_for' ? 'list last' : 'list first'}: a value not there turns the node red; the last step is on \`return 0;\``,
    data: [10],
    fn,
    args: [99],
    expected: [
      at(2, '→10', '10', 'curr@10'),
      at(3, '→10', '10[danger]', 'curr@10'),
      at(5, '→10', '10'),
    ],
  },
]);

describe('rule 3 when the first statement declares a variable', () => {
  it.each(FOR_LOOP)('$fn($args) on $data: $behaviour', async (c) => {
    const { written, message } = await stepsOf('odd_lists.c', oddLists, c);
    expect(written, message).toEqual(c.expected);
  });
});

// push_calloc / push_malloc(value, list):
//   2 struct node *n = calloc(1, sizeof *n);   (or malloc(sizeof *n))
//   3 n->value = value;
//   4 n->next = list->head;
//   5 list->head = n;
describe('a node made inline has its final value from its first step', () => {
  it.each<Case>([
    {
      behaviour: 'on the empty list: 5 on the row from line 2, though calloc made it 0',
      data: [],
      fn: 'push_calloc',
      args: [5],
      expected: [at(2, 'hidden', '5[accent]'), at(5, '→5', '5[accent]'), at(5, '→5', '5')],
    },
    {
      behaviour: 'on [10, 20]: 5 below the row from line 2, though calloc made it 0',
      data: [10, 20],
      fn: 'push_calloc',
      args: [5],
      expected: [
        at(2, '→10', '10→20 20', '', 'gap 0: 5[accent]'),
        at(4, '→10', '10→20 20', '', 'gap 0: 5[accent]→10'),
        at(5, '→5', '10→20 20', '', 'gap 0: 5[accent]→10'),
        at(5, '→5', '5→10 10→20 20'),
      ],
    },
  ])('$fn($args) on $data: $behaviour', async (c) => {
    const { written, message } = await stepsOf('odd_lists.c', oddLists, c);
    expect(written, message).toEqual(c.expected);
  });

  it.each([
    { data: [], before: [] },
    { data: [10, 20], before: [{ command: 'pop_front', args: [] }] },
  ])(
    'push_malloc(5) on $data after $before.length frees: every step draws the new node as 5',
    async ({ data, before }) => {
      const session = await listSessionWith('odd_lists.c', oddLists, data, { before });
      const { run, steps } = listStepsFor(session, 'push_malloc', [5]);
      const key = steps.at(-1)?.nodes.find((n) => n.at === 'row' && n.place === 0)?.key ?? '?';
      const firstHeld = run.steps.find((s) => s.heap[key]?.typeName === 'struct node')?.heap[key]
        ?.value.value.value;
      const context = `odd_lists.c push_malloc(5) on [${data}]${before.length ? ' after pop_front()' : ''} (${describeRun(run)})`;
      expect(steps.length, `${context}: steps`).toBeGreaterThan(0);
      expect(
        firstHeld === 5,
        `${context}: the new node ${key}'s memory on the first recorded step holding it is ${firstHeld}, not yet 5, or this case checks nothing`
      ).toBe(false);
      expect(
        steps.map((step) => step.nodes.find((n) => n.key === key)?.value ?? 'not drawn'),
        `${context}: the new node ${key}'s value in each step, from the one that creates it (line 2); the list after has 5 there`
      ).toEqual(steps.map(() => 5));
    }
  );
});

describe('a line’s text has no comments, also over several lines', () => {
  it.each<Case>([
    {
      // 2 struct node *curr = list->head;
      // 3 /* this could compare
      // 4    curr->value */ curr = curr->next;
      behaviour:
        'curr->value inside a block comment compares nothing; the code after the comment still moves curr',
      data: [10, 20],
      fn: 'walk_past_comment',
      args: [10],
      expected: [
        at(2, '→10', '10→20 20', 'curr@10'),
        at(4, '→10', '10→20 20', 'curr@20'),
        at(4, '→10', '10→20 20'),
      ],
    },
    {
      // 3 int seen = 1; /* no
      // 4    return here */ seen++;
      behaviour:
        'return inside a block comment doesn’t make line 4 a return; the last step stays on line 2',
      data: [10, 20],
      fn: 'walk_note_return',
      args: [],
      expected: [at(2, '→10', '10→20 20', 'curr@10'), at(2, '→10', '10→20 20')],
    },
    {
      // 3 printf("/*\n");
      // 4 if (curr->value == value) printf("found\n");
      behaviour: '`/*` inside a string starts no comment, so line 4 compares 10',
      data: [10, 20],
      fn: 'slash_star_in_string',
      args: [10],
      expected: [
        at(2, '→10', '10→20 20', 'curr@10'),
        at(4, '→10', '10[accent]→20 20', 'curr@10'),
        at(4, '→10', '10→20 20'),
      ],
    },
    {
      // 3 int seen = 0; // a /* here starts nothing
      // 4 if (curr->value == value) seen++;
      behaviour: '`/*` after `//` starts no comment, so line 4 compares 10',
      data: [10, 20],
      fn: 'slash_star_after_line_comment',
      args: [10],
      expected: [
        at(2, '→10', '10→20 20', 'curr@10'),
        at(4, '→10', '10[accent]→20 20', 'curr@10'),
        at(4, '→10', '10→20 20'),
      ],
    },
  ])('$fn($args) on $data: $behaviour', async (c) => {
    const { written, message } = await stepsOf('odd_lists.c', oddLists, c);
    expect(written, message).toEqual(c.expected);
  });
});

// two_lists.c: the root has head, drawn, and other, a second list of the same
// struct. Each case builds [10, 20] with append and the other list 7 → 9 with
// push_other(9), push_other(7).
const OTHER = [
  { command: 'push_other', args: [9] },
  { command: 'push_other', args: [7] },
];

describe('what is done only to another list’s nodes gives no step', () => {
  it.each<Case>([
    {
      // 2 struct node *n = new_node(value);  3 n->next = list->other;  4 list->other = n;
      behaviour: 'creating and linking a node of the other list: no step at all',
      data: [10, 20],
      before: OTHER,
      fn: 'push_other',
      args: [5],
      expected: [],
    },
    {
      // 2 curr = list->other;  3 while (curr != NULL && curr->value != value)  4 curr = curr->next;  6 return curr != NULL;
      behaviour:
        'pointing at, reading and comparing the other list’s nodes: only the last step, on the return',
      data: [10, 20],
      before: OTHER,
      fn: 'walk_other',
      args: [9],
      expected: [at(6, '→10', '10→20 20')],
    },
    {
      // 2 first = list->other;  3 list->other = first->next;  4 free(first);
      behaviour: 'relinking and freeing the other list’s node: no step at all',
      data: [10, 20],
      before: OTHER,
      fn: 'pop_other',
      args: [],
      expected: [],
    },
    {
      // 2 curr = list->head;  3 o = list->other;  4 if (o != NULL && o->value == value) o = o->next;  5 curr = curr->next;
      behaviour: 'lines that only look at the other list give no step between the drawn list’s',
      data: [10, 20],
      before: OTHER,
      fn: 'walk_both',
      args: [7],
      expected: [
        at(2, '→10', '10→20 20', 'curr@10'),
        at(5, '→10', '10→20 20', 'curr@20'),
        at(5, '→10', '10→20 20'),
      ],
    },
    {
      // 2 n = new_node(value);
      // 3 gone = list->other; list->other = gone->next; free(gone); n->next = list->head; list->head = n;
      behaviour: 'a line that frees the other list’s node and links the new node in gives one step',
      data: [10, 20],
      before: OTHER,
      fn: 'pop_other_push_head',
      args: [5],
      expected: [
        at(2, '→10', '10→20 20', '', 'gap 0: 5[accent]'),
        at(3, '→5', '10→20 20', '', 'gap 0: 5[accent]→10'),
        at(3, '→5', '5→10 10→20 20'),
      ],
    },
  ])('$fn($args): $behaviour', async (c) => {
    const { written, message } = await stepsOf('two_lists.c', twoLists, c);
    expect(written, message).toEqual(c.expected);
  });

  it('the other list is really there: 7 → 9 from the root’s other field on the first step', async () => {
    const session = await listSessionWith('two_lists.c', twoLists, [10, 20], { before: OTHER });
    const run = session.call('walk_other', 9);
    const { heap } = run.steps[0];
    const values: unknown[] = [];
    let key = heap[run.root ?? '']?.value.other.value;
    while (typeof key === 'string' && key !== '0x0' && values.length < 5) {
      values.push(heap[key]?.value.value.value);
      key = heap[key]?.value.next.value;
    }
    expect(
      values,
      `two_lists.c [10, 20] after push_other(9), push_other(7): the other list's values (${describeRun(run)})`
    ).toEqual([7, 9]);
  });
});
