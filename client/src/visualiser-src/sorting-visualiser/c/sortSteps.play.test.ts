// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import HandWrittenSortList from '@/test/handWrittenSorts/HandWrittenSortList';
import { loadedList, PAGE_SORTS, type PageSort, startSort } from '@/test/sortStage';
import { describeDrawn, firstDifference, formatSortStep, stopsOf } from '@/test/sortStepNotation';
import { formatArray, seededCases } from '@/test/sortingParity';
import { freshStages } from '@/test/stages';
import { stubSvgLayout } from '@/test/svgLayout';
import { openSorting } from './sortingProgram';
import type { SortPace, SortStep } from './sortStep';

// How each step is played (step 8c, section 24 of docs/structs-compiler.md):
// its pace, whether stepping stops after it, and what the sort has counted by
// then, and the steps in between two stops, which no recording holds. First
// worked by hand on short arrays, then against the hand-written page's
// timeline. What the steps look like while they play is in
// GraphicalSorts.sideBySide.test.ts.

stubSvgLayout();
beforeEach(freshStages);

const FN = Object.fromEntries(PAGE_SORTS.map(({ sort, fn }) => [sort, fn])) as Record<
  PageSort,
  (typeof PAGE_SORTS)[number]['fn']
>;

const COUNTED: Record<PageSort, string[]> = {
  bubble: ['passes', 'swaps'],
  insertion: ['comparisons'],
  selection: [],
  merge: ['comparisons'],
  quick: ['comparisons'],
};

/** `line pace counts`, with the counts in COUNTED's order and a `+` when the next step follows by itself. */
const describePlay = (sort: PageSort, { line, pace, pauses, counts }: SortStep) =>
  [
    `${line}`,
    pace,
    ...(COUNTED[sort].length === 0 ? [] : [COUNTED[sort].map((name) => counts[name]).join('/')]),
    ...(pauses ? [] : ['+']),
  ].join(' ');

type Case = { sort: PageSort; name: string; data: number[]; plays: string[] };

/** Bubble's counts are passes/swaps, the others' comparisons. */
const CASES: Case[] = [
  { sort: 'bubble', name: 'empty', data: [], plays: [] },
  { sort: 'bubble', name: 'one value', data: [5], plays: ['11 instant 0/0 +'] },
  {
    sort: 'bubble',
    name: 'sorted, one pass without a swap',
    data: [1, 2, 3],
    plays: [
      '5 easedBeat 1/0',
      '5 instant 1/0',
      '5 easedBeat 1/0',
      '5 instant 1/0',
      '11 instant 1/0 +',
    ],
  },
  {
    sort: 'bubble',
    name: 'reversed',
    data: [3, 2, 1],
    plays: [
      ...['5 easedBeat 1/0', '6 beat 1/1', '6 instant 1/1'],
      ...['5 easedBeat 1/1', '5 instant 1/1', '6 beat 1/2', '6 instant 1/2'],
      ...['5 easedBeat 2/2', '5 instant 2/2', '6 beat 2/3', '6 instant 2/3'],
      '11 instant 2/3 +',
    ],
  },
  {
    sort: 'bubble',
    name: 'duplicates',
    data: [2, 2],
    plays: ['5 easedBeat 1/0', '5 instant 1/0', '11 instant 1/0 +'],
  },
  { sort: 'insertion', name: 'empty', data: [], plays: [] },
  { sort: 'insertion', name: 'one value', data: [5], plays: ['3 beat 0', '11 beat 0'] },
  {
    sort: 'insertion',
    name: 'sorted',
    data: [1, 2, 3],
    plays: [
      '3 beat 0',
      ...['4 beat 0', '5 beat 0', '6 beat 1', '7 beat 1', '3 beat 1'],
      ...['4 beat 1', '5 beat 1', '6 beat 2', '7 beat 2', '3 beat 2'],
      '11 beat 2',
    ],
  },
  {
    sort: 'insertion',
    name: 'reversed',
    data: [3, 2, 1],
    plays: [
      '3 beat 0',
      ...['4 beat 0', '5 beat 0', '6 beat 1', '8 beat 1', '3 beat 1'],
      ...['4 beat 1', '5 beat 1', '6 beat 2', '8 beat 2', '5 beat 2', '6 beat 3', '8 beat 3'],
      ...['3 beat 3', '11 beat 3'],
    ],
  },
  {
    sort: 'insertion',
    name: 'duplicates',
    data: [2, 2],
    plays: [
      ...['3 beat 0', '4 beat 0', '5 beat 0', '6 beat 1', '7 beat 1', '3 beat 1'],
      '11 beat 1',
    ],
  },
  { sort: 'selection', name: 'empty', data: [], plays: ['10 instant'] },
  { sort: 'selection', name: 'one value', data: [5], plays: ['10 beat', '10 beat'] },
  {
    sort: 'selection',
    name: 'sorted',
    data: [1, 2],
    plays: ['3 beat', '5 beat', '8 beat', '2 beat', '10 beat', '10 beat'],
  },
  {
    sort: 'selection',
    name: 'reversed',
    data: [2, 1],
    plays: ['3 beat', '5 beat', '6 beat', '8 beat', '2 beat', '10 beat', '10 beat'],
  },
  {
    sort: 'selection',
    name: 'duplicates',
    data: [2, 2],
    plays: ['3 beat', '5 beat', '8 beat', '2 beat', '10 beat', '10 beat'],
  },
  { sort: 'merge', name: 'empty', data: [], plays: [] },
  { sort: 'merge', name: 'one value', data: [5], plays: [] },
  {
    sort: 'merge',
    name: 'sorted',
    data: [1, 2],
    plays: ['1 beat 0', '13 beat 1', '14 beat 1', '20 beat 1', '24 beat 1 +', '24 beat 1 +'],
  },
  {
    sort: 'merge',
    name: 'reversed, two merges',
    data: [3, 2, 1],
    plays: [
      ...['1 beat 0', '15 beat 1', '16 beat 1', '19 beat 1', '24 beat 1 +', '24 beat 1 +'],
      ...['1 beat 1', '15 beat 2', '16 beat 2', '19 beat 2', '19 beat 2'],
      ...['24 beat 2 +', '24 beat 2 +', '24 beat 2 +'],
    ],
  },
  {
    sort: 'merge',
    name: 'duplicates',
    data: [2, 2],
    plays: ['1 beat 0', '13 beat 1', '14 beat 1', '20 beat 1', '24 beat 1 +', '24 beat 1 +'],
  },
  {
    sort: 'quick',
    name: 'empty',
    data: [],
    plays: ['4 pointers 0', '4 pointers 0 +', '4 instant 0 +'],
  },
  {
    sort: 'quick',
    name: 'one value',
    data: [5],
    plays: ['4 pointers 0', '4 pointers 0 +', '4 beat 0 +', '4 beat 0'],
  },
  {
    sort: 'quick',
    name: 'sorted',
    data: [1, 2, 3],
    plays: [
      ...['5 pointers 0', '11 beat 0', '12 pointers 0', '14 comparison 1'],
      ...['15 comparison 2', '15 pointers 2', '15 comparison 3', '16 beat 3'],
      ...['19 comparison 4', '19 pointers 4', '20 beat 4', '21 beat 4'],
      ...['6 pointers 4', '4 pointers 4', '7 beat 4'],
      ...['5 pointers 4', '11 beat 4', '12 pointers 4', '14 comparison 5', '15 comparison 6'],
      ...['16 beat 6', '19 comparison 7', '19 pointers 7', '20 beat 7', '21 beat 7'],
      ...['6 pointers 7', '4 pointers 7', '7 beat 7', '4 pointers 7'],
      ...['4 pointers 7 +', '4 beat 7 +', '4 beat 7'],
    ],
  },
  ...[
    { name: 'reversed', data: [2, 1] },
    { name: 'duplicates', data: [2, 2] },
  ].map((input) => ({
    sort: 'quick' as const,
    ...input,
    plays: [
      ...['5 pointers 0', '11 beat 0', '12 pointers 0', '14 comparison 1', '15 comparison 2'],
      ...['16 beat 2', '19 comparison 3', '19 pointers 3', '20 beat 3', '21 beat 3'],
      ...['6 pointers 3', '4 pointers 3', '7 beat 3', '4 pointers 3'],
      ...['4 pointers 3 +', '4 beat 3 +', '4 beat 3'],
    ],
  })),
];

describe("each step's line, pace, counts and pause", () => {
  it.each(CASES)('$sort: $name', ({ sort, data, plays }) => {
    const steps = openSorting().run(FN[sort], data);
    const actual = steps.map((step) => describePlay(sort, step));
    expect(
      actual,
      `${FN[sort]} on ${formatArray(data)}: line, pace, ${COUNTED[sort].join('/') || 'no counts'} and + when it doesn't pause\n${firstDifference(plays, actual)}`
    ).toEqual(plays);
    steps.forEach(({ line, counts }, index) =>
      expect(
        Object.keys(counts).sort(),
        `${FN[sort]} on ${formatArray(data)}, step ${index + 1} (line ${line}): the names of its counts`
      ).toEqual(COUNTED[sort])
    );
  });
});

describe('what the steps in between show', () => {
  /** The last `count` steps, drawn, with a `+` for one that doesn't pause. */
  const lastSteps = (sort: PageSort, data: number[], count: number) =>
    openSorting()
      .run(FN[sort], data)
      .slice(-count)
      .map((step) => `${describeDrawn(formatSortStep(step))}${step.pauses ? '' : ' +'}`);

  it('merge sort puts its bars back up one at a time, left to right', () => {
    const steps = openSorting().run('run_merge_sort', [30, 20, 10]);
    expect(
      steps.slice(3, 7).map((step) => describeDrawn(formatSortStep(step))),
      'merge sort on [30, 20, 10]: the first merge ends (20 and 30, in slots 0 and 1), then the next one starts with them up'
    ).toEqual([
      'line 19: · · 10 | below: 20[accent] 30[accent] ·',
      'line 24: 20 · 10 | below: · 30[accent] ·',
      'line 24: 20 30 10',
      'line 1: 20[compare] 30[compare] 10[compare]',
    ]);
    expect(
      lastSteps('merge', [30, 20, 10], 4),
      'merge sort on [30, 20, 10]: its last value goes down, then all three go up'
    ).toEqual([
      'line 19: · · · | below: 10[accent] 20[accent] 30[accent]',
      'line 24: 10 · · | below: · 20[accent] 30[accent] +',
      'line 24: 10 20 · | below: · · 30[accent] +',
      'line 24: 10 20 30 +',
    ]);
  });

  it('quick sort hides its pointers, turns every bar accent, then plain', () => {
    expect(
      lastSteps('quick', [20, 10], 4),
      'quick sort on [20, 10]: its last four steps, all on line 4'
    ).toEqual([
      'line 4: 10[accent label plain grey] 20[accent label plain grey] | pointers: compare@2 compare@1',
      'line 4: 10[accent label plain grey] 20[accent label plain grey] +',
      'line 4: 10[accent label plain] 20[accent label plain] +',
      'line 4: 10 20',
    ]);
  });

  it('bubble sort ends with everything plain on line 11, without a stop of its own', () => {
    expect(
      lastSteps('bubble', [20, 10], 3),
      'bubble sort on [20, 10]: its last three steps'
    ).toEqual(['line 6: 10 20[accent]', 'line 6: 10 20', 'line 11: 10 20 +']);
  });
});

/** What section 24's table calls a step that has motions of these lengths, in ms. */
const paceOf = (durations: number[]): SortPace | `${number} ms` => {
  const lasts = Math.max(...durations);
  switch (lasts) {
    case 400:
      return durations.includes(10) ? 'easedBeat' : 'beat';
    case 300:
      return 'pointers';
    case 150:
      return 'comparison';
    case 1:
      return 'instant';
    default:
      return `${lasts} ms`;
  }
};

/** The hand-written page's timeline, as describePlay writes sorting.c's steps. */
const pagePlays = (sort: PageSort, data: number[]): string[] => {
  freshStages();
  const { producer } = startSort(loadedList(HandWrittenSortList, data), sort);
  return producer.allRunners.map(({ runners, line, isTimestamped, counter, counters }) => {
    const counted = counters ?? (counter === undefined ? {} : { comparisons: counter });
    return describePlay(sort, {
      line: line!,
      pace: paceOf(runners.map((runner) => runner.duration())),
      pauses: isTimestamped,
      counts: counted,
    } as SortStep);
  });
};

describe.each(PAGE_SORTS)("$fn has the hand-written page's timeline", ({ sort, fn }) => {
  const INPUTS = [
    { name: 'empty', data: [] },
    { name: 'one value', data: [42] },
    { name: 'sorted', data: [10, 20, 30, 40, 50] },
    { name: 'reversed', data: [50, 40, 30, 20, 10] },
    { name: 'repeats', data: [30, 10, 30, 20, 10] },
    { name: 'all the same', data: [7, 7, 7, 7] },
    { name: 'negative values', data: [-5, 10, -20, 0, -5, 3] },
    ...seededCases(20261229, 12, 12).map(({ seed, kind, values }) => ({
      name: `seed ${seed} (${kind})`,
      data: values,
    })),
  ];

  it.each(INPUTS)('$name', ({ name, data }) => {
    const steps = openSorting().run(fn, data);
    const [expected, actual] = [
      pagePlays(sort, data),
      steps.map((step) => describePlay(sort, step)),
    ];
    expect(
      actual,
      `${fn} on ${name} ${formatArray(data)}: every step's line, pace, counts and + when it doesn't pause, against the hand-written page's timeline\n${firstDifference(expected, actual)}`
    ).toEqual(expected);
    expect(
      stopsOf(steps).at(-1),
      `${fn} on ${name} ${formatArray(data)}: the run ends at a stop`
    ).toBe(steps.at(-1));
  });
});

it('shares the bars that stay the same between steps, so a long array fits in memory', () => {
  const data = Array.from({ length: 200 }, (_, index) => index);
  const steps = openSorting().run('run_quicksort', data);
  const bars = new Set(steps.flatMap((step) => step.bars));
  const copied = steps.length * data.length;
  expect(
    bars.size,
    `run_quicksort on 200 sorted values: ${steps.length} steps should share all but a few bars each, not hold ${copied} of their own`
  ).toBeLessThan(steps.length * 3);
});
