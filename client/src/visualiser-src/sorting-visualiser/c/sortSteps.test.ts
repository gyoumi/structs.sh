import { describe, expect, it } from 'vitest';
import { barProblems, describeStep, firstDifference } from '@/test/sortStepNotation';
import { openSorting, type SortingOperation } from './sortingProgram';

// Every step of each sort in sorting.c on short arrays, worked by hand from the
// C and the tables in section 25 of docs/structs-compiler.md, with the pace,
// pauses and counts of section 24. A step reads
//   line 6: 1[accent] 2[accent] 3 | passes 1 | swaps 1
// where `[accent]` is a bar's colour, `label plain` its number's when that
// differs, `grey` a faded bar and `·` an empty place. `below` is merge sort's
// second row and `pointers` are quick sort's i and j, with the place each is
// under. A step is a beat that pauses unless it says something else.

type Case = { name: string; data: number[]; steps: string[]; ids?: string };

const bubble = (passes: number, swaps: number) => `passes ${passes} | swaps ${swaps}`;

const BUBBLE: Case[] = [
  { name: 'no values', data: [], steps: [`line 2:  | ${bubble(0, 0)}`] },
  { name: 'one value', data: [5], steps: [`line 2: 5 | ${bubble(0, 0)}`] },
  {
    name: 'sorted: one pass without a swap, so it breaks',
    data: [1, 2, 3],
    steps: [
      `line 5: 1[accent] 2[accent] 3 | ${bubble(1, 0)}`,
      `line 5: 1 2[accent] 3[accent] | ${bubble(1, 0)}`,
      `line 11: 1 2 3 | ${bubble(1, 0)}`,
    ],
  },
  {
    name: 'reversed: every pass swaps, so the passes run out and it never breaks',
    data: [3, 2, 1],
    steps: [
      `line 5: 3[accent] 2[accent] 1 | ${bubble(1, 0)}`,
      `line 6: 2[accent] 3[accent] 1 | ${bubble(1, 1)}`,
      `line 5: 2 3[accent] 1[accent] | ${bubble(1, 1)}`,
      `line 6: 2 1[accent] 3[accent] | ${bubble(1, 2)}`,
      `line 5: 2[accent] 1[accent] 3 | ${bubble(2, 2)}`,
      `line 6: 1[accent] 2[accent] 3 | ${bubble(2, 3)}`,
      `line 6: 1 2 3 | ${bubble(2, 3)}`,
    ],
  },
  {
    name: 'a second pass without a swap',
    data: [2, 1, 3],
    steps: [
      `line 5: 2[accent] 1[accent] 3 | ${bubble(1, 0)}`,
      `line 6: 1[accent] 2[accent] 3 | ${bubble(1, 1)}`,
      `line 5: 1 2[accent] 3[accent] | ${bubble(1, 1)}`,
      `line 5: 1[accent] 2[accent] 3 | ${bubble(2, 1)}`,
      `line 11: 1 2 3 | ${bubble(2, 1)}`,
    ],
  },
  {
    name: 'equal values, which stay in their places',
    data: [2, 2],
    steps: [`line 5: 2[accent] 2[accent] | ${bubble(1, 0)}`, `line 11: 2 2 | ${bubble(1, 0)}`],
    ids: '0 1',
  },
];

const comparisons = (count: number) => `comparisons ${count}`;

const INSERTION: Case[] = [
  { name: 'no values', data: [], steps: [`line 3:  | ${comparisons(0)}`] },
  { name: 'one value', data: [5], steps: [`line 3: 5 | ${comparisons(0)}`] },
  {
    name: 'sorted: the value stays where it is',
    data: [1, 2],
    steps: [
      `line 3: 1[accent] 2 | ${comparisons(0)}`,
      `line 4: 1[accent] 2[compare] | ${comparisons(0)}`,
      `line 6: 1[compare] 2[compare] | ${comparisons(1)}`,
      `line 7: 1[accent] 2[compare] | ${comparisons(1)}`,
      `line 3: 1[accent] 2[accent] | ${comparisons(1)}`,
      `line 3: 1 2 | ${comparisons(1)}`,
    ],
  },
  {
    name: 'reversed: each value goes to the front',
    data: [3, 2, 1],
    steps: [
      `line 3: 3[accent] 2 1 | ${comparisons(0)}`,
      `line 4: 3[accent] 2[compare] 1 | ${comparisons(0)}`,
      `line 6: 3[compare] 2[compare] 1 | ${comparisons(1)}`,
      `line 8: 2[compare] 3[accent] 1 | ${comparisons(1)}`,
      `line 3: 2[accent] 3[accent] 1 | ${comparisons(1)}`,
      `line 4: 2[accent] 3[accent] 1[compare] | ${comparisons(1)}`,
      `line 6: 2[accent] 3[compare] 1[compare] | ${comparisons(2)}`,
      `line 8: 2[accent] 1[compare] 3[accent] | ${comparisons(2)}`,
      `line 6: 2[compare] 1[compare] 3[accent] | ${comparisons(3)}`,
      `line 8: 1[compare] 2[accent] 3[accent] | ${comparisons(3)}`,
      `line 3: 1[accent] 2[accent] 3[accent] | ${comparisons(3)}`,
      `line 3: 1 2 3 | ${comparisons(3)}`,
    ],
  },
  {
    name: 'a value that passes one and stops at the next',
    data: [1, 3, 2],
    steps: [
      `line 3: 1[accent] 3 2 | ${comparisons(0)}`,
      `line 4: 1[accent] 3[compare] 2 | ${comparisons(0)}`,
      `line 6: 1[compare] 3[compare] 2 | ${comparisons(1)}`,
      `line 7: 1[accent] 3[compare] 2 | ${comparisons(1)}`,
      `line 3: 1[accent] 3[accent] 2 | ${comparisons(1)}`,
      `line 4: 1[accent] 3[accent] 2[compare] | ${comparisons(1)}`,
      `line 6: 1[accent] 3[compare] 2[compare] | ${comparisons(2)}`,
      `line 8: 1[accent] 2[compare] 3[accent] | ${comparisons(2)}`,
      `line 6: 1[compare] 2[compare] 3[accent] | ${comparisons(3)}`,
      `line 7: 1[accent] 2[compare] 3[accent] | ${comparisons(3)}`,
      `line 3: 1[accent] 2[accent] 3[accent] | ${comparisons(3)}`,
      `line 3: 1 2 3 | ${comparisons(3)}`,
    ],
  },
  {
    name: 'equal values, which stay in their places',
    data: [2, 2],
    steps: [
      `line 3: 2[accent] 2 | ${comparisons(0)}`,
      `line 4: 2[accent] 2[compare] | ${comparisons(0)}`,
      `line 6: 2[compare] 2[compare] | ${comparisons(1)}`,
      `line 7: 2[accent] 2[compare] | ${comparisons(1)}`,
      `line 3: 2[accent] 2[accent] | ${comparisons(1)}`,
      `line 3: 2 2 | ${comparisons(1)}`,
    ],
    ids: '0 1',
  },
];

const SELECTION: Case[] = [
  { name: 'no values', data: [], steps: ['line 2: '] },
  { name: 'one value', data: [5], steps: ['line 2: 5'] },
  {
    name: 'sorted: nothing swaps, and the last value checked turns plain on line 2',
    data: [1, 2, 3],
    steps: [
      'line 3: 1[pointer] 2 3',
      'line 5: 1[pointer] 2[compare] 3',
      'line 5: 1[pointer] 2 3[compare]',
      'line 2: 1[accent] 2 3',
      'line 3: 1[accent] 2[pointer] 3',
      'line 5: 1[accent] 2[pointer] 3[compare]',
      'line 2: 1[accent] 2[accent] 3',
      'line 2: 1 2 3',
    ],
  },
  {
    name: 'a new smallest in each round, once with a value after it',
    data: [3, 1, 2],
    steps: [
      'line 3: 3[pointer] 1 2',
      'line 5: 3[pointer] 1[compare] 2',
      'line 6: 3 1[pointer] 2',
      'line 5: 3 1[pointer] 2[compare]',
      'line 8: 1[pointer] 3[pointer] 2',
      'line 2: 1[accent] 3 2',
      'line 3: 1[accent] 3[pointer] 2',
      'line 5: 1[accent] 3[pointer] 2[compare]',
      'line 6: 1[accent] 3 2[pointer]',
      'line 8: 1[accent] 2[pointer] 3[pointer]',
      'line 2: 1[accent] 2[accent] 3',
      'line 2: 1 2 3',
    ],
  },
  {
    name: 'reversed: two smallest so far in one round',
    data: [3, 2, 1],
    steps: [
      'line 3: 3[pointer] 2 1',
      'line 5: 3[pointer] 2[compare] 1',
      'line 6: 3 2[pointer] 1',
      'line 5: 3 2[pointer] 1[compare]',
      'line 6: 3 2 1[pointer]',
      'line 8: 1[pointer] 2 3[pointer]',
      'line 2: 1[accent] 2 3',
      'line 3: 1[accent] 2[pointer] 3',
      'line 5: 1[accent] 2[pointer] 3[compare]',
      'line 2: 1[accent] 2[accent] 3',
      'line 2: 1 2 3',
    ],
  },
  {
    name: 'equal values: the first stays the smallest',
    data: [2, 2],
    steps: [
      'line 3: 2[pointer] 2',
      'line 5: 2[pointer] 2[compare]',
      'line 2: 2[accent] 2',
      'line 2: 2 2',
    ],
    ids: '0 1',
  },
];

const MERGE: Case[] = [
  { name: 'no values', data: [], steps: [`line 3:  | ${comparisons(0)}`] },
  { name: 'one value', data: [5], steps: [`line 3: 5 | ${comparisons(0)}`] },
  {
    name: 'equal values: the left one goes first, and the bars going up end it at rest',
    data: [2, 2],
    steps: [
      `line 10: 2[compare] 2[compare] | ${comparisons(0)}`,
      `line 13: 2[pointer] 2[pointer] | ${comparisons(1)}`,
      `line 14: · 2[pointer] | below: 2[accent] · | ${comparisons(1)}`,
      `line 20: · · | below: 2[accent] 2[accent] | ${comparisons(1)}`,
      `line 24: 2 · | below: · 2[accent] | ${comparisons(1)} | no pause`,
      `line 24: 2 2 | ${comparisons(1)} | no pause`,
    ],
    ids: '0 1',
  },
  {
    name: 'the right value goes first, and line 19 copies two values, a step each',
    data: [3, 2, 1],
    steps: [
      `line 10: 3[compare] 2[compare] 1 | ${comparisons(0)}`,
      `line 13: 3[pointer] 2[pointer] 1 | ${comparisons(1)}`,
      `line 16: 3[pointer] · 1 | below: 2[accent] · · | ${comparisons(1)}`,
      `line 19: · · 1 | below: 2[accent] 3[accent] · | ${comparisons(1)}`,
      `line 24: 2 · 1 | below: · 3[accent] · | ${comparisons(1)} | no pause`,
      `line 24: 2 3 1 | ${comparisons(1)} | no pause`,
      `line 10: 2[compare] 3[compare] 1[compare] | ${comparisons(1)}`,
      `line 13: 2[pointer] 3[compare] 1[pointer] | ${comparisons(2)}`,
      `line 16: 2[pointer] 3[compare] · | below: 1[accent] · · | ${comparisons(2)}`,
      `line 19: · 3[compare] · | below: 1[accent] 2[accent] · | ${comparisons(2)}`,
      `line 19: · · · | below: 1[accent] 2[accent] 3[accent] | ${comparisons(2)}`,
      `line 24: 1 · · | below: · 2[accent] 3[accent] | ${comparisons(2)} | no pause`,
      `line 24: 1 2 · | below: · · 3[accent] | ${comparisons(2)} | no pause`,
      `line 24: 1 2 3 | ${comparisons(2)} | no pause`,
    ],
  },
  {
    name: 'a merge that starts part of the way along, and one that takes from both sides',
    data: [1, 3, 2, 4],
    steps: [
      `line 10: 1[compare] 3[compare] 2 4 | ${comparisons(0)}`,
      `line 13: 1[pointer] 3[pointer] 2 4 | ${comparisons(1)}`,
      `line 14: · 3[pointer] 2 4 | below: 1[accent] · · · | ${comparisons(1)}`,
      `line 20: · · 2 4 | below: 1[accent] 3[accent] · · | ${comparisons(1)}`,
      `line 24: 1 · 2 4 | below: · 3[accent] · · | ${comparisons(1)} | no pause`,
      `line 24: 1 3 2 4 | ${comparisons(1)} | no pause`,
      `line 10: 1 3 2[compare] 4[compare] | ${comparisons(1)}`,
      `line 13: 1 3 2[pointer] 4[pointer] | ${comparisons(2)}`,
      `line 14: 1 3 · 4[pointer] | below: · · 2[accent] · | ${comparisons(2)}`,
      `line 20: 1 3 · · | below: · · 2[accent] 4[accent] | ${comparisons(2)}`,
      `line 24: 1 3 2 · | below: · · · 4[accent] | ${comparisons(2)} | no pause`,
      `line 24: 1 3 2 4 | ${comparisons(2)} | no pause`,
      `line 10: 1[compare] 3[compare] 2[compare] 4[compare] | ${comparisons(2)}`,
      `line 13: 1[pointer] 3[compare] 2[pointer] 4[compare] | ${comparisons(3)}`,
      `line 14: · 3[compare] 2[pointer] 4[compare] | below: 1[accent] · · · | ${comparisons(3)}`,
      `line 13: · 3[pointer] 2[pointer] 4[compare] | below: 1[accent] · · · | ${comparisons(4)}`,
      `line 16: · 3[pointer] · 4[compare] | below: 1[accent] 2[accent] · · | ${comparisons(4)}`,
      `line 13: · 3[pointer] · 4[pointer] | below: 1[accent] 2[accent] · · | ${comparisons(5)}`,
      `line 14: · · · 4[pointer] | below: 1[accent] 2[accent] 3[accent] · | ${comparisons(5)}`,
      `line 20: · · · · | below: 1[accent] 2[accent] 3[accent] 4[accent] | ${comparisons(5)}`,
      `line 24: 1 · · · | below: · 2[accent] 3[accent] 4[accent] | ${comparisons(5)} | no pause`,
      `line 24: 1 2 · · | below: · · 3[accent] 4[accent] | ${comparisons(5)} | no pause`,
      `line 24: 1 2 3 · | below: · · · 4[accent] | ${comparisons(5)} | no pause`,
      `line 24: 1 2 3 4 | ${comparisons(5)} | no pause`,
    ],
  },
];

/** A bar the sort has finished with: faded, with a plain number. */
const DONE = '[accent label plain grey]';

/** A quick sort step: line, bars, where i and j are, what follows the pointers, the count and the pace. */
const quick = (
  line: number,
  bars: string,
  [i, j]: [number, number],
  trace: string,
  count: number,
  pace: 'beat' | 'pointers' | 'comparison' = 'beat'
) =>
  [
    `line ${line}: ${bars}`,
    `pointers: pointer@${i} danger@${j}`,
    ...(trace === '' ? [] : [trace]),
    comparisons(count),
    ...(pace === 'beat' ? [] : [`${pace} pace`]),
  ].join(' | ');

const QUICK: Case[] = [
  { name: 'no values', data: [], steps: [`line 4:  | ${comparisons(0)}`] },
  { name: 'one value', data: [5], steps: [`line 4: 5 | ${comparisons(0)}`] },
  {
    name: 'the pivot already in place: no step on line 20, and an empty range left of it',
    data: [1, 2],
    steps: [
      quick(5, '1 2', [0, 1], '', 0, 'pointers'),
      quick(11, '1[compare] 2', [0, 1], 'pivot 1', 0),
      quick(12, '1[compare] 2', [1, 1], 'pivot 1', 0, 'pointers'),
      quick(14, '1[compare] 2[pointer]', [1, 1], 'pivot 1: 2 <= 1 false pointer', 1, 'comparison'),
      quick(15, '1[compare] 2[danger]', [1, 1], 'pivot 1: 1 < 2 true danger', 2, 'comparison'),
      quick(16, '1[compare] 2[danger]', [1, 1], 'pivot 1', 2),
      quick(19, '1[compare] 2[compare]', [1, 1], 'pivot 1: 2 < 1 false compare', 3, 'comparison'),
      quick(19, '1[compare] 2[compare]', [1, 0], 'pivot 1', 3, 'pointers'),
      quick(21, '1 2', [1, 0], 'pivot 1', 3),
      quick(6, '1[grey] 2[grey]', [0, -1], '', 3, 'pointers'),
      quick(7, `1${DONE} 2`, [1, 1], '', 3),
      `line 4: 1 2 | ${comparisons(3)}`,
    ],
  },
  {
    name: 'the pivot swaps into place, j stays where it is on line 19, and an empty range right of it',
    data: [2, 1],
    steps: [
      quick(5, '2 1', [0, 1], '', 0, 'pointers'),
      quick(11, '2[compare] 1', [0, 1], 'pivot 2', 0),
      quick(12, '2[compare] 1', [1, 1], 'pivot 2', 0, 'pointers'),
      quick(14, '2[compare] 1[pointer]', [1, 1], 'pivot 2: 1 <= 2 true pointer', 1, 'comparison'),
      quick(15, '2[compare] 1[danger]', [1, 1], 'pivot 2: 2 < 1 false danger', 2, 'comparison'),
      quick(16, '2[compare] 1[pointer]', [1, 1], 'pivot 2', 2),
      quick(19, '2[compare] 1[compare]', [1, 1], 'pivot 2: 1 < 2 true compare', 3, 'comparison'),
      quick(19, '2[compare] 1[compare]', [1, 1], 'pivot 2', 3, 'pointers'),
      quick(20, '1[compare] 2[compare]', [1, 1], 'pivot 2', 3),
      quick(21, '1 2', [1, 1], 'pivot 2', 3),
      quick(6, '1 2[grey]', [0, 0], '', 3, 'pointers'),
      quick(7, `1${DONE} 2${DONE}`, [2, 1], '', 3),
      `line 4: 1 2 | ${comparisons(3)}`,
    ],
  },
  {
    name: 'equal values, which stay in their places; one that equals the pivot is not larger',
    data: [2, 2],
    steps: [
      quick(5, '2 2', [0, 1], '', 0, 'pointers'),
      quick(11, '2[compare] 2', [0, 1], 'pivot 2', 0),
      quick(12, '2[compare] 2', [1, 1], 'pivot 2', 0, 'pointers'),
      quick(14, '2[compare] 2[pointer]', [1, 1], 'pivot 2: 2 <= 2 true pointer', 1, 'comparison'),
      quick(15, '2[compare] 2[danger]', [1, 1], 'pivot 2: 2 < 2 false danger', 2, 'comparison'),
      quick(16, '2[compare] 2[pointer]', [1, 1], 'pivot 2', 2),
      quick(19, '2[compare] 2[compare]', [1, 1], 'pivot 2: 2 < 2 false compare', 3, 'comparison'),
      quick(19, '2[compare] 2[compare]', [1, 0], 'pivot 2', 3, 'pointers'),
      quick(21, '2 2', [1, 0], 'pivot 2', 3),
      quick(6, '2[grey] 2[grey]', [0, -1], '', 3, 'pointers'),
      quick(7, `2${DONE} 2`, [1, 1], '', 3),
      `line 4: 2 2 | ${comparisons(3)}`,
    ],
    ids: '0 1',
  },
  {
    name: 'both scans move, two values swap with their colours, and a second partition on the right',
    data: [2, 4, 1, 3],
    steps: [
      quick(5, '2 4 1 3', [0, 3], '', 0, 'pointers'),
      quick(11, '2[compare] 4 1 3', [0, 3], 'pivot 2', 0),
      quick(12, '2[compare] 4 1 3', [1, 3], 'pivot 2', 0, 'pointers'),
      quick(
        14,
        '2[compare] 4[pointer] 1 3',
        [1, 3],
        'pivot 2: 4 <= 2 false pointer',
        1,
        'comparison'
      ),
      quick(
        15,
        '2[compare] 4[pointer] 1 3[danger]',
        [1, 3],
        'pivot 2: 2 < 3 true danger',
        2,
        'comparison'
      ),
      quick(15, '2[compare] 4[pointer] 1 3[danger]', [1, 2], 'pivot 2', 2, 'pointers'),
      quick(
        15,
        '2[compare] 4[pointer] 1[danger] 3[danger]',
        [1, 2],
        'pivot 2: 2 < 1 false danger',
        3,
        'comparison'
      ),
      quick(17, '2[compare] 1[danger] 4[pointer] 3[danger]', [1, 2], 'pivot 2', 3),
      quick(
        14,
        '2[compare] 1[pointer] 4[pointer] 3[danger]',
        [1, 2],
        'pivot 2: 1 <= 2 true pointer',
        4,
        'comparison'
      ),
      quick(14, '2[compare] 1[pointer] 4[pointer] 3[danger]', [2, 2], 'pivot 2', 4, 'pointers'),
      quick(
        14,
        '2[compare] 1[pointer] 4[pointer] 3[danger]',
        [2, 2],
        'pivot 2: 4 <= 2 false pointer',
        5,
        'comparison'
      ),
      quick(
        15,
        '2[compare] 1[pointer] 4[danger] 3[danger]',
        [2, 2],
        'pivot 2: 2 < 4 true danger',
        6,
        'comparison'
      ),
      quick(16, '2[compare] 1[pointer] 4[danger] 3[danger]', [2, 2], 'pivot 2', 6),
      quick(
        19,
        '2[compare] 1[pointer] 4[compare] 3[danger]',
        [2, 2],
        'pivot 2: 4 < 2 false compare',
        7,
        'comparison'
      ),
      quick(19, '2[compare] 1[pointer] 4[compare] 3[danger]', [2, 1], 'pivot 2', 7, 'pointers'),
      quick(20, '1[pointer] 2[compare] 4[compare] 3[danger]', [2, 1], 'pivot 2', 7),
      quick(21, '1 2 4 3', [2, 1], 'pivot 2', 7),
      quick(6, '1 2[grey] 4[grey] 3[grey]', [0, 0], '', 7, 'pointers'),
      quick(7, `1${DONE} 2${DONE} 4 3`, [2, 3], '', 7),
      quick(5, `1${DONE} 2${DONE} 4 3`, [2, 3], '', 7, 'pointers'),
      quick(11, `1${DONE} 2${DONE} 4[compare] 3`, [2, 3], 'pivot 4', 7),
      quick(12, `1${DONE} 2${DONE} 4[compare] 3`, [3, 3], 'pivot 4', 7, 'pointers'),
      quick(
        14,
        `1${DONE} 2${DONE} 4[compare] 3[pointer]`,
        [3, 3],
        'pivot 4: 3 <= 4 true pointer',
        8,
        'comparison'
      ),
      quick(
        15,
        `1${DONE} 2${DONE} 4[compare] 3[danger]`,
        [3, 3],
        'pivot 4: 4 < 3 false danger',
        9,
        'comparison'
      ),
      quick(16, `1${DONE} 2${DONE} 4[compare] 3[pointer]`, [3, 3], 'pivot 4', 9),
      quick(
        19,
        `1${DONE} 2${DONE} 4[compare] 3[compare]`,
        [3, 3],
        'pivot 4: 3 < 4 true compare',
        10,
        'comparison'
      ),
      quick(19, `1${DONE} 2${DONE} 4[compare] 3[compare]`, [3, 3], 'pivot 4', 10, 'pointers'),
      quick(20, `1${DONE} 2${DONE} 3[compare] 4[compare]`, [3, 3], 'pivot 4', 10),
      quick(21, `1${DONE} 2${DONE} 3 4`, [3, 3], 'pivot 4', 10),
      quick(6, `1${DONE} 2${DONE} 3 4[grey]`, [2, 2], '', 10, 'pointers'),
      quick(7, `1${DONE} 2${DONE} 3${DONE} 4${DONE}`, [4, 3], '', 10),
      `line 4: 1 2 3 4 | ${comparisons(10)}`,
    ],
  },
];

describe.each<{ fn: SortingOperation; cases: Case[] }>([
  { fn: 'bubble_sort', cases: BUBBLE },
  { fn: 'insertionSort', cases: INSERTION },
  { fn: 'selection_sort', cases: SELECTION },
  { fn: 'run_merge_sort', cases: MERGE },
  { fn: 'run_quicksort', cases: QUICK },
])('$fn', ({ fn, cases }) => {
  it.each(cases)('$data: $name', ({ name, data, steps, ids }) => {
    const run = openSorting().run(fn, data);
    const what = `${fn} on [${data}] (${name})`;
    const actual = run.map(describeStep);
    expect(actual, `${what}: every step\n${firstDifference(steps, actual)}`).toEqual(steps);
    run.forEach(({ bars, pointers }, index) => {
      const names = pointers.map((pointer) => pointer.name).join(' ');
      expect(
        [barProblems(bars, data), names],
        `${what}, step ${index + 1} (${actual[index]}): problems with the bars, and the pointers' names, i then j`
      ).toEqual([[], names === '' ? '' : 'i j']);
    });
    const from = run.at(-1)?.bars.map((bar) => bar.id) ?? [];
    expect(from.join(' '), `${what}: the starting place of each bar in the last step`).toBe(
      ids ?? from.map((_, slot) => data.indexOf(run.at(-1)!.bars[slot].value)).join(' ')
    );
  });
});
