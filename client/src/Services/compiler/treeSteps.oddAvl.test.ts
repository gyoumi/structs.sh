import { describe, expect, it } from 'vitest';
import avl from '../../visualiser-src/avl-tree-visualiser/c/avl.c?session';
import oddAvl from './fixtures/odd_avl.c?session';
import renamed from './fixtures/renamed_avl.c?session';
import {
  describeRun,
  describeSteps,
  sessionWith,
  stepsFor,
  type WrittenStep,
} from './__tests__/treeStepsTestKit';

// treeSteps' rules 7 (moves), 8, 9 and 10 on C written in other ways than
// avl.c. The operations are in ./fixtures/odd_avl.c, and each expected step was
// worked out by hand from the rules in docs/structs-compiler.md, section 6.
// Lines are the operation's own, from 1.

const at = (line: number, nodes: string, edges = ''): WrittenStep => ({ line, nodes, edges });

describe('treeSteps assumes none of avl.c’s names', () => {
  // renamed_avl.c: plant is insert, uproot is delete, lowest is find_min,
  // measure is update_height; Leaf (struct leaf) is struct node, with key, lo
  // and hi for value, left and right.
  it.each([
    { what: 'a double rotation', data: [30, 10], fn: 'insert', value: 20 },
    { what: 'a single rotation below the root', data: [50, 30, 70, 20], fn: 'insert', value: 10 },
    { what: 'an insert with no rotation', data: [50, 30, 70], fn: 'insert', value: 20 },
    { what: 'a duplicate', data: [50, 30, 70], fn: 'insert', value: 30 },
    {
      what: 'a delete with two children and a rotation',
      data: [50, 30, 70, 20, 60, 80, 90],
      fn: 'delete',
      value: 50,
    },
    { what: 'a delete and a double rotation', data: [20, 10, 40, 30], fn: 'delete', value: 10 },
    { what: 'a missing value', data: [50, 30, 70], fn: 'delete', value: 45 },
  ])('$what gives avl.c’s steps in a program with other names', async (c) => {
    const renamedFn = c.fn === 'insert' ? 'plant' : 'uproot';
    const expected = stepsFor(await sessionWith('avl.c', avl, 'insert', c.data), c.fn, c.value);
    const actual = stepsFor(
      await sessionWith('renamed_avl.c', renamed, 'plant', c.data),
      renamedFn,
      c.value
    );
    expect(
      expected.written.length,
      `avl.c ${c.fn}(${c.value}) on [${c.data}]: it has steps to compare with`
    ).toBeGreaterThan(0);
    expect(
      actual.written,
      [
        `renamed_avl.c ${renamedFn}(${c.value}) after inserting [${c.data}]: the same steps as avl.c's ${c.fn}(${c.value}), by line, values, tones and places`,
        `Expected (avl.c):\n${describeSteps(expected.written)}`,
        `Actual (renamed_avl.c):\n${describeSteps(actual.written)}`,
        `The run: ${describeRun(actual.run)}`,
      ].join('\n')
    ).toEqual(expected.written);
  });
});

type Case = {
  behaviour: string;
  data: number[];
  fn: string;
  args: number[];
  expected: WrittenStep[];
};

const TREE = '30@0,1 50[outline]@1,0 70@2,1';
const EDGES = '50→30 50→70';

const FINDING: Case[] = [
  {
    behaviour: 'a helper that finds a node by recursing gives a step for each node on the way down',
    data: [50, 30, 70, 60, 55],
    fn: 'see_lowest',
    args: [],
    expected: [
      at(2, '30@0,1 50[outline]@1,0 55@2,3 60@3,2 70@4,1', '50→30 50→70 60→55 70→60'),
      at(4, '30@0,1 50[outline]@1,0 55@2,3 60@3,2 70[outline]@4,1', '50→30 50→70 60→55 70→60[lit]'),
      at(
        4,
        '30@0,1 50[outline]@1,0 55@2,3 60[outline]@3,2 70[outline]@4,1',
        '50→30 50→70 60→55[lit] 70→60[lit]'
      ),
      // The last of them goes on to the next line, which does nothing the page shows.
      at(
        5,
        '30@0,1 50[outline]@1,0 55[lit]@2,3 60[outline]@3,2 70[outline]@4,1',
        '50→30 50→70 60→55[lit] 70→60[lit]'
      ),
      at(5, '30@0,1 50@1,0 55@2,3 60@3,2 70@4,1', '50→30 50→70 60→55 70→60'),
    ],
  },
  {
    behaviour: 'a helper that goes down to the right lights the right edges',
    data: [50, 30, 40],
    fn: 'see_highest',
    args: [],
    expected: [
      at(2, '30@0,1 40@1,2 50[outline]@2,0', '30→40 50→30'),
      at(4, '30[outline]@0,1 40@1,2 50[outline]@2,0', '30→40[lit] 50→30'),
      at(5, '30[outline]@0,1 40[lit]@1,2 50[outline]@2,0', '30→40[lit] 50→30'),
      at(5, '30@0,1 40@1,2 50@2,0', '30→40 50→30'),
    ],
  },
  {
    behaviour: 'a helper that returns the node it was given gives one step, with that node lit',
    data: [50, 30, 70],
    fn: 'see_right',
    args: [],
    expected: [
      at(2, TREE, EDGES),
      at(5, '30@0,1 50[outline]@1,0 70[lit]@2,1', EDGES),
      at(5, '30@0,1 50@1,0 70@2,1', EDGES),
    ],
  },
  {
    behaviour: 'the same when that node is the call’s own',
    data: [50, 30, 70],
    fn: 'see_itself',
    args: [],
    expected: [
      at(2, TREE, EDGES),
      at(5, '30@0,1 50[lit]@1,0 70@2,1', EDGES),
      at(5, '30@0,1 50@1,0 70@2,1', EDGES),
    ],
  },
  {
    behaviour: 'a helper that returns NULL finds no node, so it has no step',
    data: [50, 30, 70],
    fn: 'see_none',
    args: [],
    expected: [at(5, TREE, EDGES), at(5, '30@0,1 50@1,0 70@2,1', EDGES)],
  },
];

const VALUES: Case[] = [
  {
    behaviour: 'a value changed without a helper, on a node that keeps its outline',
    data: [50, 30],
    fn: 'set_value',
    args: [55],
    expected: [
      at(2, '30@0,1 50[outline]@1,0', '50→30'),
      at(4, '30@0,1 55[outline]@1,0', '55→30'),
      at(5, '30@0,1 55@1,0', '55→30'),
    ],
  },
  {
    behaviour: 'a value set to what it was isn’t a change, so the node that holds it is red',
    data: [50, 30],
    fn: 'set_value',
    args: [50],
    expected: [at(4, '30@0,1 50[red]@1,0', '50→30'), at(5, '30@0,1 50@1,0', '50→30')],
  },
  {
    behaviour: 'a value a helper changes counts for the line that called it, and moves nothing',
    data: [50, 30],
    fn: 'put_value',
    args: [55],
    expected: [
      at(2, '30@0,1 50[outline]@1,0', '50→30'),
      at(4, '30@0,1 55[outline]@1,0', '55→30'),
      at(5, '30@0,1 55@1,0', '55→30'),
    ],
  },
  {
    behaviour:
      'a call that only recurses twice and returns doesn’t look back, though the tree changes',
    data: [50, 30],
    fn: 'raise_all',
    args: [5],
    expected: [
      at(2, '30@0,1 50[outline]@1,0', '50→30'),
      at(4, '30@0,1 55[outline]@1,0', '55→30'),
      at(5, '30@0,1 55[outline]@1,0', '55→30[lit]'),
      at(2, '30[outline]@0,1 55[outline]@1,0', '55→30[lit]'),
      at(4, '35[outline]@0,1 55[outline]@1,0', '55→35[lit]'),
      at(3, '35@0,1 55@1,0', '55→35'),
    ],
  },
];

const LINKS: Case[] = [
  {
    behaviour: 'links a helper changes aren’t a move when they leave a ring of nodes on its own',
    data: [50, 30, 20],
    fn: 'tie_off',
    args: [],
    expected: [at(2, '20@0,2 30@1,1 50[outline]@2,0', '20→30 30→20'), at(3, '50@0,0', '')],
  },
  {
    behaviour:
      'links a helper changes aren’t a move while a node has two parents, nor are links changed without a helper',
    data: [50, 30, 70],
    fn: 'hand_over',
    args: [],
    expected: [
      at(2, TREE, EDGES),
      at(4, TREE, '50→30 50→70 70→30'),
      at(5, TREE, '50→70 70→30'),
      at(6, '50@0,0 30@1,2 70@2,1', '50→70 70→30'),
    ],
  },
  {
    behaviour: 'a rotation by a helper is a move in an operation that doesn’t recurse',
    data: [50, 30, 70],
    fn: 'turn_root',
    args: [],
    expected: [at(2, TREE, EDGES), at(4, '30@0,2 50@1,1 70@2,0', '50→30 70→50')],
  },
  {
    behaviour:
      'a rotation kept in a variable isn’t a move, as 70 has two parents until the next line links it, without a helper',
    data: [50, 30, 70, 80],
    fn: 'turn_right_child',
    args: [],
    expected: [
      at(2, '30@0,1 50[outline]@1,0 70@2,1 80@3,2', '50→30 50→70 70→80'),
      at(4, '30@0,1 50[outline]@1,0 70@2,1 80@3,2', '50→30 50→70 80→70'),
      at(5, '30@0,1 50[outline]@1,0 70@2,1 80@3,2', '50→30 50→80 80→70'),
      at(6, '30@0,1 50@1,0 70@2,2 80@3,1', '50→30 50→80 80→70'),
    ],
  },
];

/** Inserting 20 into 50 and 30, up to the new node, by rules 1, 4 and 5. */
const INSERT_20 = [
  at(4, '30@0,1 50[outline]@1,0', '50→30'),
  at(5, '30@0,1 50[outline]@1,0', '50→30[lit]'),
  at(4, '30[outline]@0,1 50[outline]@1,0', '50→30[lit]'),
  at(5, '30[outline]@0,1 50[outline]@1,0', '30→↙[lit] 50→30[lit]'),
  at(3, '20[lit]@0,2 30[outline]@1,1 50[outline]@2,0', '30→20[lit] 50→30[lit]'),
];

const WAY_BACK_UP: Case[] = [
  {
    behaviour:
      'a void helper called after recursing makes each call look back, though it changes nothing itself',
    data: [50, 30],
    fn: 'insert_looking',
    args: [20],
    expected: [
      ...INSERT_20,
      at(9, '20[lit]@0,2 30@1,1 50[outline]@2,0', '30→20 50→30[lit]'),
      at(9, '20[lit]@0,2 30@1,1 50@2,0', '30→20 50→30'),
      at(9, '20@0,2 30@1,1 50@2,0', '30→20 50→30'),
    ],
  },
  {
    behaviour: 'a line that calls a helper but returns doesn’t make a call look back',
    data: [50, 30],
    fn: 'insert_through',
    args: [20],
    expected: [...INSERT_20, at(8, '20@0,2 30@1,1 50@2,0', '30→20 50→30')],
  },
  {
    behaviour: 'a check on one line that doesn’t hold lights nothing, though C goes on to the next',
    data: [50, 30],
    fn: 'insert_checking',
    args: [20],
    expected: [
      ...INSERT_20,
      at(10, '20[lit]@0,2 30@1,1 50[outline]@2,0', '30→20 50→30[lit]'),
      at(10, '20[lit]@0,2 30@1,1 50@2,0', '30→20 50→30'),
      at(10, '20@0,2 30@1,1 50@2,0', '30→20 50→30'),
    ],
  },
  {
    behaviour: 'a check that holds after recursing lights nothing in a call that runs no helper',
    data: [50, 30],
    fn: 'insert_testing',
    args: [20],
    expected: [...INSERT_20, at(10, '20@0,2 30@1,1 50@2,0', '30→20 50→30')],
  },
  {
    behaviour: 'a helper called after recursing has no step when the tree doesn’t change',
    data: [50, 30],
    fn: 'walk_left_looking',
    args: [],
    expected: [
      at(2, '30@0,1 50[outline]@1,0', '50→30'),
      at(4, '30@0,1 50[outline]@1,0', '50→30[lit]'),
      at(2, '30[outline]@0,1 50[outline]@1,0', '50→30[lit]'),
      at(3, '30@0,1 50@1,0', '50→30'),
    ],
  },
  {
    behaviour: 'a returning line that changes a link, but isn’t a move, still leaves its node',
    data: [50, 30, 70],
    fn: 'insert_cutting',
    args: [20],
    expected: [
      at(2, '30@0,1 50[outline]@1,0 70@2,1', '50→30 50→70'),
      at(4, '30@0,1 50[outline]@1,0 70@2,1', '50→30[lit] 50→70'),
      at(2, '30[outline]@0,1 50[outline]@1,0 70@2,1', '50→30[lit] 50→70'),
      at(4, '30[outline]@0,1 50[outline]@1,0 70@2,1', '30→↙[lit] 50→30[lit] 50→70'),
      at(3, '20[lit]@0,2 30[outline]@1,1 50[outline]@2,0 70@3,1', '30→20[lit] 50→30[lit] 50→70'),
      at(6, '20[lit]@0,2 30@1,1 50[outline]@2,0 70@3,1', '30→20 50→30[lit] 50→70'),
      at(6, '20[lit]@0,2 30@1,1 50@2,0 70@3,1', '30→20 50→30'),
      at(6, '20@0,2 30@1,1 50@2,0', '30→20 50→30'),
    ],
  },
];

describe('treeSteps on other ways of writing C', () => {
  it.each([
    ...FINDING.map((c) => ({ rule: 'rule 9, finds a node', ...c })),
    ...VALUES.map((c) => ({ rule: 'rule 8, changes a value', ...c })),
    ...LINKS.map((c) => ({ rule: 'rule 7, changes a link', ...c })),
    ...WAY_BACK_UP.map((c) => ({ rule: 'rule 10, looks back', ...c })),
  ])(
    '$rule: $fn($args) on [$data]: $behaviour',
    async ({ rule, behaviour, data, fn, args, expected }) => {
      const session = await sessionWith('odd_avl.c', oddAvl, 'insert', data);
      const { run, operation, written } = stepsFor(session, fn, ...args);
      expect(
        written,
        [
          `odd_avl.c ${fn}(${args}) after inserting [${data}], ${rule}: ${behaviour}`,
          `The operation:\n${operation.code}`,
          `Expected (line | nodes | edges):\n${describeSteps(expected)}`,
          `Actual:\n${describeSteps(written)}`,
          `The run (function:line@depth): ${describeRun(run)}`,
        ].join('\n')
      ).toEqual(expected);
    }
  );
});
