// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { formatArray, seededCases } from '@/test/sortingParity';
import {
  loadedPair,
  PAGE_SORTS,
  type PageAction,
  type PageSort,
  sessionDifferences,
  sortDifferences,
  type Visits,
} from '@/test/sortStage';
import { stubSvgLayout } from '@/test/svgLayout';

// Today's sorting page, which runs sorting.c, beside the hand-written page it
// replaced (step 8c, section 24 of docs/structs-compiler.md). On the same values
// they must last as long, stop at the same times, and at every time looked at
// show the same drawing, line, counts and trace. sortStage.ts does the
// comparing. Needs the instrumenter built first: `pnpm run instrumenter`.

stubSvgLayout();
beforeEach(() => setCanvasTheme(canvasThemes.light));
afterEach(() => setCanvasTheme());

const SORTS = PAGE_SORTS.map(({ sort }) => sort);

/** What the page is recorded on: every sort's inputs in e2e/fixtures/visualiser-steps/sorting-algorithms/. */
const RECORDED = [
  { name: 'empty', data: [] },
  { name: 'one value', data: [42] },
  { name: 'two in order', data: [10, 20] },
  { name: 'two out of order', data: [20, 10] },
  { name: 'sorted', data: [10, 20, 30, 40, 50] },
  { name: 'reversed', data: [50, 40, 30, 20, 10] },
  { name: 'repeats', data: [30, 10, 30, 20, 10] },
  { name: 'all the same', data: [30, 30, 30, 30] },
  { name: 'mixed', data: [40, 10, 60, 30, 50, 20] },
  { name: 'zero and 99', data: [99, 0, 50] },
  { name: 'a value left in place', data: [30, 10, 40, 20] },
  { name: 'both sides of the pivot', data: [30, 40, 10, 50, 20] },
];

const LONG = [
  42, 7, 93, 18, 64, 0, 55, 31, 88, 12, 76, 3, 49, 99, 25, 61, 9, 70, 36, 84, 15, 57, 28, 95, 4, 67,
  40, 21, 80, 52,
];

const differencesOn = (sort: PageSort, data: number[], visits: Visits) =>
  sortDifferences(loadedPair(data), sort, visits);

const explain = (found: string[]) =>
  `the hand-written page is what's expected, sorting.c's page the actual:\n${found.join('\n')}`;

/** Compares `sort` on each array, stopping at the first that differs, and says how many were compared. */
const compareAll = (sort: PageSort, arrays: number[][], visits: Visits) => {
  let compared = 0;
  let found: string[] = [];
  arrays.some((data) => {
    compared += 1;
    found = differencesOn(sort, data, visits);
    return found.length > 0;
  });
  return { compared, found };
};

/** Every array of `length` values taken from `values`. */
const everyArray = (values: number[], length: number): number[][] =>
  length === 0
    ? [[]]
    : everyArray(values, length - 1).flatMap((rest) => values.map((value) => [...rest, value]));

const everyOrder = (values: number[]): number[][] =>
  values.length === 0
    ? [[]]
    : values.flatMap((first) =>
        everyOrder(values.filter((value) => value !== first)).map((rest) => [first, ...rest])
      );

const UP_TO_THREE = [0, 1, 2, 3].flatMap((length) => everyArray([-1, 0, 2], length));
const FOUR = [...everyArray([5, 60], 4), ...everyOrder([10, 20, 30, 40])];

describe.each(SORTS)('%s beside the hand-written page', (sort) => {
  it.each(RECORDED)(
    'plays the same at every moment, forwards and backwards: $name',
    ({ name, data }) => {
      const found = differencesOn(sort, data, { backwards: true });
      expect(found, `${sort}, ${name}: ${explain(found)}`).toEqual([]);
    }
  );

  it('plays the same on every array of up to 3 values from -1, 0, 2', () => {
    const { compared, found } = compareAll(sort, UP_TO_THREE, { closeness: 'one' });
    expect(found, explain(found)).toEqual([]);
    expect(compared, 'arrays compared: 1 + 3 + 9 + 27').toBe(40);
  });

  it('plays the same on every array of 4 values from 5, 60 and every order of 10 to 40', () => {
    const { compared, found } = compareAll(sort, FOUR, { closeness: 'one' });
    expect(found, explain(found)).toEqual([]);
    expect(compared, 'arrays compared: 16 + 24').toBe(40);
  });

  // 2 to 14 values; moved so that some are negative.
  it.each(seededCases(20261228, 4, 3))(
    'plays the same on random values, seed $seed ($kind)',
    ({ seed, kind, values }) => {
      const data = values.map((value) => 7 * (value - 4));
      const found = differencesOn(sort, data, { closeness: 'one' });
      expect(found, `seed ${seed} (${kind}): ${explain(found)}`).toEqual([]);
    }
  );

  it('plays the same on 30 values', () => {
    const found = differencesOn(sort, LONG, { closeness: 'one' });
    expect(found, explain(found)).toEqual([]);
  });

  it('plays the same wherever the slider is dragged to first', () => {
    const data = [40, 10, 60, 30, 50, 20];
    const found = [
      [0.62, 0.18, 1, 0, 0.47],
      [1, 0.5],
      [0.31, 0.32, 0.9, 0.1],
    ].flatMap((jumps) => differencesOn(sort, data, { jumps }));
    expect(found, `jumping about on ${formatArray(data)}: ${explain(found)}`).toEqual([]);
  });
});

describe('several things in turn on one page', () => {
  const SESSIONS: { name: string; data: number[]; actions: PageAction[] }[] = [
    {
      name: 'every sort, each on what the last one sorted',
      data: [30, 10, 30, 20, 10],
      actions: ['quick', 'merge', 'bubble', 'selection', 'insertion', 'quick'],
    },
    {
      name: 'every sort, with new values added before each',
      data: [20, 10],
      actions: [
        'merge',
        { add: [5] },
        'quick',
        { add: [15, 5] },
        'bubble',
        { add: [0] },
        'insertion',
        { add: [12] },
        'selection',
        { add: [99, 1] },
        'merge',
      ],
    },
    {
      name: 'every sort, with values removed before each',
      data: [70, 30, 50, 10, 60, 20, 40, 30],
      actions: [
        'quick',
        { remove: [30] },
        'merge',
        { remove: [70, 999] },
        'insertion',
        { add: [35, 5] },
        { remove: [10] },
        'selection',
        { remove: [5] },
        'bubble',
        { remove: [20, 35, 40, 50, 60] },
        'quick',
      ],
    },
    ...SORTS.map((sort) => ({
      name: `${sort} sort twice, then again with a value to place`,
      data: [30, 10, 20, 10],
      actions: [sort, sort, { add: [15] }, sort],
    })),
    ...SORTS.map((sort, index) => ({
      name: `${sort} sort left part of the way through for another`,
      data: [40, 10, 60, 30, 50, 20],
      actions: [{ leave: sort }, { add: [35, 5] }, { leave: sort }, SORTS[(index + 1) % 5]],
    })),
  ];

  it.each(SESSIONS)('$name', ({ data, actions }) => {
    const found = sessionDifferences(loadedPair(data), actions, { closeness: 'one' });
    expect(
      found,
      `${JSON.stringify(actions)} from ${formatArray(data)}: ${explain(found)}`
    ).toEqual([]);
  });

  it('in the dark theme', () => {
    setCanvasTheme(canvasThemes.dark);
    const actions: PageAction[] = [...SORTS, { add: [15] }, ...SORTS];
    const found = sessionDifferences(loadedPair([30, 10, 40, 20]), actions, { closeness: 'one' });
    expect(found, `${JSON.stringify(actions)}: ${explain(found)}`).toEqual([]);
  });
});
