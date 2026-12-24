import { describe, expect, it } from 'vitest';
import linkedList from '../../visualiser-src/linked-list-visualiser/c/linked_list.c?session';
import oddLists from './fixtures/odd_lists.c?session';
import renamedList from './fixtures/renamed_list.c?session';
import {
  describeListOp,
  describeListSteps,
  type ListOp,
  listSessionWith,
  listStepsFor,
  type WrittenListStep,
} from './__tests__/listStepsTestKit';
import { describeRun } from './__tests__/treeStepsTestKit';

// listSteps' rules (section 15 of docs/structs-compiler.md, "From a run to
// steps") on C that isn't the linked list page's. The programs are in
// ./fixtures, each with a comment saying what it's for. Each expected step
// was worked out by hand from the rules, in the notation of the page's
// recordings (e2e/support/list-notation.ts): [accent] is lit, [danger] red,
// ⌒ a curved arrow, `name@place n` a pointer at a place with no node.

const at = (
  line: number,
  head: string,
  row: string,
  pointers = '',
  below = ''
): WrittenListStep => ({
  line,
  head,
  row,
  below,
  pointers,
});

type Case = {
  behaviour: string;
  data: number[];
  fn: string;
  args: number[];
  expected: WrittenListStep[];
};

const CASES: Case[] = [
  {
    behaviour: 'a line that creates a node, links it and points head at it gives one step',
    data: [10, 20],
    fn: 'push_line',
    args: [5],
    expected: [at(2, '→5', '10→20 20', '', 'gap 0: 5[accent]→10'), at(2, '→5', '5→10 10→20 20')],
  },
  {
    behaviour:
      'a node a helper frees goes on the line that called it; the pointer at it stays; head curves over it',
    data: [10, 20, 30],
    fn: 'pop_front',
    args: [],
    expected: [
      at(2, '→10', '10[accent]→20 20→30 30', 'first@10'),
      at(3, '⌒20', '10[accent]→20 20→30 30', 'first@10'),
      at(4, '⌒20', '· 20→30 30', 'first@place 0'),
      at(4, '→20', '20→30 30'),
    ],
  },
  {
    behaviour:
      'pointing a variable at NULL gives no step and the pointer stays; the last step keeps the latest line',
    data: [10, 20],
    fn: 'walk_to_end',
    args: [],
    expected: [
      at(2, '→10', '10→20 20', 'curr@10'),
      at(4, '→10', '10→20 20', 'curr@20'),
      at(4, '→10', '10→20 20'),
    ],
  },
  {
    behaviour:
      'a value compared is red, then lit where it is the first argument; the last step is on the bare `return;`',
    data: [10, 20, 30],
    fn: 'find_first',
    args: [20],
    expected: [
      at(2, '→10', '10→20 20→30 30', 'curr@10'),
      at(4, '→10', '10[danger]→20 20→30 30', 'curr@10'),
      at(7, '→10', '10[danger]→20 20→30 30', 'curr@20'),
      at(4, '→10', '10[danger]→20 20[accent]→30 30', 'curr@20'),
      at(5, '→10', '10→20 20→30 30'),
    ],
  },
  {
    behaviour:
      'with no return reached, the last step is on the latest step’s line, not the loop’s last check',
    data: [10],
    fn: 'find_first',
    args: [99],
    expected: [
      at(2, '→10', '10', 'curr@10'),
      at(4, '→10', '10[danger]', 'curr@10'),
      at(4, '→10', '10'),
    ],
  },
  {
    behaviour: 'a comment that says return doesn’t make the last stop a return',
    data: [10, 20],
    fn: 'walk_and_note',
    args: [],
    expected: [at(2, '→10', '10→20 20', 'curr@10'), at(2, '→10', '10→20 20')],
  },
  {
    behaviour: 'a string that says return doesn’t make the last stop a return',
    data: [10, 20],
    fn: 'walk_and_say',
    args: [],
    expected: [at(2, '→10', '10→20 20', 'curr@10'), at(2, '→10', '10→20 20')],
  },
  {
    behaviour:
      'pointers with other names, in the order they first appear; a node another pointer is already on is red',
    data: [10, 20, 30],
    fn: 'slow_and_fast',
    args: [],
    expected: [
      at(2, '→10', '10→20 20→30 30', 'slow@10'),
      at(3, '→10', '10[danger]→20 20→30 30', 'slow@10 fast@10'),
      at(4, '→10', '10[danger]→20 20→30 30', 'slow@10 fast@20'),
      at(5, '→10', '10[danger]→20 20[danger]→30 30', 'slow@20 fast@20'),
      at(5, '→10', '10→20 20→30 30'),
    ],
  },
  {
    behaviour:
      'arrows follow changed links and nodes stay put: a link back to place 0 and head to place 1 are curved',
    data: [10, 20],
    fn: 'swap_front',
    args: [],
    expected: [
      at(2, '→10', '10→20 20⌒10'),
      at(3, '⌒20', '10→20 20⌒10'),
      at(4, '⌒20', '10 20⌒10'),
      at(4, '→20', '20→10 10'),
    ],
  },
  {
    behaviour: 'lines that draw nothing, and no return, give no steps',
    data: [10],
    fn: 'nothing',
    args: [],
    expected: [],
  },
  {
    behaviour: 'a run that crashes after creating a node gives no steps',
    data: [10],
    fn: 'crash_after_push',
    args: [5],
    expected: [],
  },
];

describe('listSteps on other ways of writing C', () => {
  it.each(CASES)(
    '$fn($args) on $data: $behaviour',
    async ({ behaviour, data, fn, args, expected }) => {
      const session = await listSessionWith('odd_lists.c', oddLists, data);
      const { run, written } = listStepsFor(session, fn, args);
      expect(
        written,
        [
          `odd_lists.c ${fn}(${args}) on [${data}]: ${behaviour}`,
          `Expected:\n${describeListSteps(expected)}`,
          `Actual:\n${describeListSteps(written)}`,
          `The run (function:line@depth): ${describeRun(run)}`,
        ].join('\n')
      ).toEqual(expected);
    }
  );

  it('crash_after_push(5) really crashes, after the new node is on the heap and at the head', async () => {
    const session = await listSessionWith('odd_lists.c', oddLists, [10]);
    const { run } = listStepsFor(session, 'crash_after_push', [5]);
    expect(
      'crashed' in run.end,
      `odd_lists.c crash_after_push(5) on [10]: crashed (${describeRun(run)})`
    ).toBe(true);
    const pushed = run.steps.find((step) => {
      const head = step.heap[run.root ?? '']?.value.head?.value;
      const node = typeof head === 'string' ? step.heap[head] : undefined;
      return node?.typeName === 'struct node' && node.value.value.value === 5;
    });
    expect(
      pushed?.line,
      `odd_lists.c crash_after_push(5) on [10]: a recorded step, before the crash, whose heap has a struct node holding 5 that the root's head points to; the line of the first such step (${describeRun(run)})`
    ).toBeDefined();
  });

  it('linked_list.c’s delete past the end crashes and gives no steps', async () => {
    const session = await listSessionWith('linked_list.c', linkedList, [10, 20]);
    const { run, steps } = listStepsFor(session, 'delete', [5]);
    expect(
      'crashed' in run.end,
      `linked_list.c delete(5) on [10, 20]: crashed (${describeRun(run)})`
    ).toBe(true);
    expect(steps, `linked_list.c delete(5) on [10, 20], a run that crashed: listSteps`).toEqual([]);
  });
});

// renamed_list.c is linked_list.c with every name changed and the list first.
const RENAMED: Record<string, string> = {
  prepend: 'push_front',
  append: 'push_back',
  insert: 'put',
  search: 'find',
  delete: 'cut',
};
const POINTER_NAMES: Record<string, string> = { curr: 'walker', prev: 'trail' };

const SAME_STEPS: { data: number[]; op: ListOp }[] = [
  { data: [10, 20, 30], op: { command: 'prepend', args: [5] } },
  { data: [], op: { command: 'append', args: [40] } },
  { data: [10, 20, 30], op: { command: 'append', args: [40] } },
  { data: [10, 20, 30, 40], op: { command: 'insert', args: [15, 2] } },
  { data: [10, 20, 30], op: { command: 'insert', args: [5, 0] } },
  { data: [10, 20, 30, 20, 40], op: { command: 'search', args: [20] } },
  { data: [10, 20, 30], op: { command: 'search', args: [99] } },
  { data: [10, 20, 30], op: { command: 'delete', args: [0] } },
  { data: [10, 20, 30, 40], op: { command: 'delete', args: [2] } },
];

describe('listSteps assumes no names', () => {
  it.each(
    SAME_STEPS.map((c) => ({ ...c, label: `${describeListOp(c.op)} on [${c.data.join(', ')}]` }))
  )('$label gives linked_list.c’s steps in renamed_list.c', async ({ data, op }) => {
    const theirs = listStepsFor(
      await listSessionWith('linked_list.c', linkedList, data),
      op.command,
      op.args
    );
    const renamedFn = RENAMED[op.command];
    const session = await listSessionWith('renamed_list.c', renamedList, data, {
      add: 'push_back',
    });
    const ours = listStepsFor(session, renamedFn, op.args);
    const expected = theirs.written.map((step) => ({
      ...step,
      pointers: step.pointers.replace(
        /\b(curr|prev)@/g,
        (_, name: string) => `${POINTER_NAMES[name]}@`
      ),
    }));
    expect(
      theirs.written.length,
      `linked_list.c ${describeListOp(op)} on [${data}]: it has steps to compare with`
    ).toBeGreaterThan(0);
    expect(
      ours.written,
      [
        `renamed_list.c ${renamedFn}(${op.args}) on [${data}], where the list field is \`first\` (not the struct's first field), the node's fields are \`key\` and \`after\`, the list comes first and the pointers are walker and trail: the same steps as linked_list.c's ${describeListOp(op)}, curr and prev renamed`,
        `Expected (linked_list.c):\n${describeListSteps(expected)}`,
        `Actual (renamed_list.c):\n${describeListSteps(ours.written)}`,
        `The run: ${describeRun(ours.run)}`,
      ].join('\n')
    ).toEqual(expected);
  });
});

describe('listSteps’ keys', () => {
  it.each([
    {
      label: 'insert(15, 2) on [10, 20, 30, 40]',
      data: [10, 20, 30, 40],
      op: { command: 'insert', args: [15, 2] },
    },
    {
      label: 'delete(1) on [10, 20, 30, 20]',
      data: [10, 20, 30, 20],
      op: { command: 'delete', args: [1] },
    },
  ])(
    '$label: each node’s key is its address on the heap, and arrows end at drawn keys',
    async ({ data, op }) => {
      const session = await listSessionWith('linked_list.c', linkedList, data);
      const { run, steps } = listStepsFor(session, op.command, op.args);
      const valueAt = (key: string) =>
        run.steps
          .map((step) => step.heap[key])
          .findLast((entry) => entry?.typeName === 'struct node')?.value.value.value;
      const problems = steps.flatMap((step, i) => {
        const keys = step.nodes.map((n) => n.key);
        const arrows = [step.head, ...step.nodes.map((n) => n.next)].flatMap((a) =>
          a ? [a.to] : []
        );
        return [
          ...step.nodes
            .filter((n) => valueAt(n.key) !== n.value)
            .map(
              (n) =>
                `step ${i + 1}: node ${n.value} has key ${n.key}, a struct node holding ${valueAt(n.key)} on the last step of the run that has it`
            ),
          ...arrows
            .filter((to) => !keys.includes(to))
            .map((to) => `step ${i + 1}: an arrow ends at ${to}, not a drawn node's key`),
        ];
      });
      expect(
        steps.length,
        `linked_list.c ${describeListOp(op)} on [${data}]: steps`
      ).toBeGreaterThan(0);
      expect(
        problems,
        `linked_list.c ${describeListOp(op)} on [${data}] (${describeRun(run)})`
      ).toEqual([]);
    }
  );
});
