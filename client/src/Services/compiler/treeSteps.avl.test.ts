import { describe, expect, it } from 'vitest';
import avl from '../../visualiser-src/avl-tree-visualiser/c/avl.c?session';
import {
  describeRun,
  describeSteps,
  sessionWith,
  stepsFor,
  type WrittenStep,
} from './__tests__/treeStepsTestKit';

// treeSteps' general rules on avl.c, with none of the AVL page's special cases
// (docs/structs-compiler.md, section 6; avlSteps, which adds those of section
// 20, is checked against the page itself). Each expected step was worked out by
// hand from the rules, whose numbers are beside them. Lines are the operation's
// own, from 1.

const at = (line: number, nodes: string, edges = ''): WrittenStep => ({ line, nodes, edges });

type Case = {
  behaviour: string;
  /** Inserted in this order, which never rotates. */
  data: number[];
  fn: string;
  value: number;
  expected: WrittenStep[];
};

const CASES: Case[] = [
  {
    behaviour: 'a double rotation',
    data: [30, 10],
    fn: 'insert',
    value: 20,
    expected: [
      // 1, on the comparison the call ends up at; then 4.
      at(4, '10@0,1 30[outline]@1,0', '30→10'),
      at(5, '10@0,1 30[outline]@1,0', '30→10[lit]'),
      at(6, '10[outline]@0,1 30[outline]@1,0', '30→10[lit]'),
      // 4, to a missing child that is filled.
      at(7, '10[outline]@0,1 30[outline]@1,0', '10→↘[lit] 30→10[lit]'),
      // 5.
      at(3, '10[outline]@0,1 20[lit]@1,2 30[outline]@2,0', '10→20[lit] 30→10[lit]'),
      // 10, returning leaves 10. The new node stays lit.
      at(22, '10@0,1 20[lit]@1,2 30[outline]@2,0', '10→20 30→10[lit]'),
      // 10, a test that holds: the call's own node, then the one the next line moves.
      at(13, '10@0,1 20[lit]@1,2 30[lit]@2,0', '10→20 30→10[lit]'),
      at(14, '10[lit]@0,1 20[lit]@1,2 30[lit]@2,0', '10→20 30→10[lit]'),
      // 7, a move below 30, which keeps its tone and its lit edge.
      at(15, '10@0,2 20@1,1 30[lit]@2,0', '20→10 30→20[lit]'),
      // 7, a move of the whole tree. It looks like the tree after, so there is no last step.
      at(16, '10@0,1 20@1,0 30@2,1', '20→10 20→30'),
    ],
  },
  {
    behaviour: 'a successor two levels down, then a rotation',
    data: [50, 30, 70, 20, 60, 80, 90],
    fn: 'delete',
    value: 50,
    expected: [
      // 1, the wanted value, on the last check before the case with two children.
      at(
        13,
        '20@0,2 30@1,1 50[lit]@2,0 60@3,2 70@4,1 80@5,2 90@6,3',
        '30→20 50→30 50→70 70→60 70→80 80→90'
      ),
      // 9, a step for each node on the way down from 70.
      at(
        18,
        '20@0,2 30@1,1 50[lit]@2,0 60@3,2 70[outline]@4,1 80@5,2 90@6,3',
        '30→20 50→30 50→70 70→60[lit] 70→80 80→90'
      ),
      at(
        18,
        '20@0,2 30@1,1 50[lit]@2,0 60[lit]@3,2 70[outline]@4,1 80@5,2 90@6,3',
        '30→20 50→30 50→70 70→60[lit] 70→80 80→90'
      ),
      // 8.
      at(
        19,
        '20@0,2 30@1,1 60#1[lit]@2,0 60#2[lit]@3,2 70[outline]@4,1 80@5,2 90@6,3',
        '30→20 60#1→30 60#1→70 70→60#2[lit] 70→80 80→90'
      ),
      // 4, and the call it makes wants 60, not 50.
      at(
        20,
        '20@0,2 30@1,1 60#1[lit]@2,0 60#2[lit]@3,2 70[outline]@4,1 80@5,2 90@6,3',
        '30→20 60#1→30 60#1→70[lit] 70→60#2[lit] 70→80 80→90'
      ),
      // 1 and 4 again, on nodes and an edge that already have their tones.
      at(
        4,
        '20@0,2 30@1,1 60#1[lit]@2,0 60#2[lit]@3,2 70[outline]@4,1 80@5,2 90@6,3',
        '30→20 60#1→30 60#1→70[lit] 70→60#2[lit] 70→80 80→90'
      ),
      at(
        5,
        '20@0,2 30@1,1 60#1[lit]@2,0 60#2[lit]@3,2 70[outline]@4,1 80@5,2 90@6,3',
        '30→20 60#1→30 60#1→70[lit] 70→60#2[lit] 70→80 80→90'
      ),
      // 1, the wanted value, on the line that picks the case with no left child.
      at(
        10,
        '20@0,2 30@1,1 60#1[lit]@2,0 60#2[lit]@3,2 70[outline]@4,1 80@5,2 90@6,3',
        '30→20 60#1→30 60#1→70[lit] 70→60#2[lit] 70→80 80→90'
      ),
      // 6. Nothing takes its place, so the edge to it goes too.
      at(
        11,
        '20@0,2 30@1,1 60[lit]@2,0 70[outline]@4,1 80@5,2 90@6,3',
        '30→20 60→30 60→70[lit] 70→80 80→90'
      ),
      // 10, a test that holds. The next line is another test, so it's the call's own node.
      at(
        31,
        '20@0,2 30@1,1 60[lit]@2,0 70[lit]@4,1 80@5,2 90@6,3',
        '30→20 60→30 60→70[lit] 70→80 80→90'
      ),
      // 7, a move below 60, which keeps its tone and the lit edge that leads to the moved nodes.
      at(
        35,
        '20@0,2 30@1,1 60[lit]@2,0 70@3,2 80@4,1 90@5,2',
        '30→20 60→30 60→80[lit] 80→70 80→90'
      ),
      // 10, returning leaves 60. It looks like the tree after, so there is no last step.
      at(37, '20@0,2 30@1,1 60@2,0 70@3,2 80@4,1 90@5,2', '30→20 60→30 60→80 80→70 80→90'),
    ],
  },
  {
    behaviour: 'no rotation: each node turns plain on the way up, and the new one at the end',
    data: [50, 30, 70],
    fn: 'insert',
    value: 20,
    expected: [
      at(4, '30@0,1 50[outline]@1,0 70@2,1', '50→30 50→70'),
      at(5, '30@0,1 50[outline]@1,0 70@2,1', '50→30[lit] 50→70'),
      at(4, '30[outline]@0,1 50[outline]@1,0 70@2,1', '50→30[lit] 50→70'),
      at(5, '30[outline]@0,1 50[outline]@1,0 70@2,1', '30→↙[lit] 50→30[lit] 50→70'),
      at(3, '20[lit]@0,2 30[outline]@1,1 50[outline]@2,0 70@3,1', '30→20[lit] 50→30[lit] 50→70'),
      at(22, '20[lit]@0,2 30@1,1 50[outline]@2,0 70@3,1', '30→20 50→30[lit] 50→70'),
      at(22, '20[lit]@0,2 30@1,1 50@2,0 70@3,1', '30→20 50→30 50→70'),
      // The last step: 20 was still lit. No line returns later, so it stays on this one.
      at(22, '20@0,2 30@1,1 50@2,0 70@3,1', '30→20 50→30 50→70'),
    ],
  },
  {
    behaviour: 'a missing value: rule 10 doesn’t apply, as the tree doesn’t change',
    data: [50, 30, 70],
    fn: 'delete',
    value: 45,
    expected: [
      at(4, '30@0,1 50[outline]@1,0 70@2,1', '50→30 50→70'),
      at(5, '30@0,1 50[outline]@1,0 70@2,1', '50→30[lit] 50→70'),
      // The walk to the missing child has no step, and doesn't move this one's line.
      at(6, '30[outline]@0,1 50[outline]@1,0 70@2,1', '50→30[lit] 50→70'),
      at(3, '30@0,1 50@1,0 70@2,1', '50→30 50→70'),
    ],
  },
  {
    behaviour: 'a duplicate: the node is red, and rule 10 doesn’t apply',
    data: [50, 30, 70],
    fn: 'insert',
    value: 30,
    expected: [
      at(4, '30@0,1 50[outline]@1,0 70@2,1', '50→30 50→70'),
      at(5, '30@0,1 50[outline]@1,0 70@2,1', '50→30[lit] 50→70'),
      at(8, '30[red]@0,1 50[outline]@1,0 70@2,1', '50→30[lit] 50→70'),
      at(9, '30@0,1 50@1,0 70@2,1', '50→30 50→70'),
    ],
  },
];

describe('treeSteps on avl.c, by the general rules alone', () => {
  it.each(CASES)('$fn($value) on [$data]: $behaviour', async (c) => {
    const { behaviour, data, fn, value, expected } = c;
    const session = await sessionWith('avl.c', avl, 'insert', data);
    const { run, written } = stepsFor(session, fn, value);
    expect(
      written,
      [
        `treeSteps for avl.c ${fn}(${value}) after inserting [${data}]: ${behaviour}. Steps as line | nodes | edges, without the page's special cases`,
        `Expected, by the rules in section 6:\n${describeSteps(expected)}`,
        `Actual:\n${describeSteps(written)}`,
        `The run (function:line@depth): ${describeRun(run)}`,
      ].join('\n')
    ).toEqual(expected);
  });
});
