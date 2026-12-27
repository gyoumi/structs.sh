// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { describeWholeStep, firstDifference } from '@/test/sortStepNotation';
import { formatArray, seededCases } from '@/test/sortingParity';
import { type PageSort, playOnPage } from '@/test/sortingPlay';
import { stubSvgLayout } from '@/test/svgLayout';
import { openSorting, type SortingOperation } from './sortingProgram';
import type { SortStep } from './sortStep';

// Plays the page's hand-written mergeSort and quickSort beside sorting.c on
// arrays the recordings don't hold, and compares every "Next step" stop: the
// line, each bar (which one it is, its place, row, colours and fading), the
// pointers, the trace, and the comparisons counted so far.

stubSvgLayout();

const SORTS: { sort: PageSort; fn: SortingOperation; compares: (step: SortStep) => boolean }[] = [
  { sort: 'merge', fn: 'run_merge_sort', compares: ({ line }) => line === 13 || line === 15 },
  { sort: 'quick', fn: 'run_quicksort', compares: ({ trace }) => trace?.comparison !== undefined },
];

const describeStop = (step: SortStep, comparisons: number) =>
  `${describeWholeStep(step)} | comparisons so far: ${comparisons}`;

/** The first stop where sorting.c shows something else than the page, or '' when there's none. */
const differenceOn = ({ sort, fn, compares }: (typeof SORTS)[number], data: number[]) => {
  const page = playOnPage(sort, data).map(({ step, comparisons }) =>
    describeStop(step, comparisons)
  );
  let comparisons = 0;
  const compiled = openSorting()
    .run(fn, data)
    .map((step) => {
      comparisons += compares(step) ? 1 : 0;
      return describeStop(step, comparisons);
    });
  const difference = firstDifference(page, compiled);
  return difference === '' ? '' : `${fn} on ${formatArray(data)}: ${difference}`;
};

const SHOWN_DIFFERENCES = 3;

const checkAll = (what: string, sort: (typeof SORTS)[number], arrays: number[][]) => {
  const differences = arrays
    .map((data) => differenceOn(sort, data))
    .filter((found) => found !== '');
  expect(
    differences.slice(0, SHOWN_DIFFERENCES),
    `${what}: sorting.c's steps differ from the page's (expected) on ${differences.length} of ${arrays.length} arrays; the first ones:\n${differences.slice(0, SHOWN_DIFFERENCES).join('\n')}`
  ).toEqual([]);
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

describe.each(SORTS)("$fn beside the page's $sort sort", (sort) => {
  it('reads a play off the page', () => {
    const stops = playOnPage(sort.sort, [20, 10]);
    expect(
      { stops: stops.length, comparisons: stops.at(-1)?.comparisons },
      `the page's ${sort.sort} sort on [20, 10]: stops as recorded in ${sort.sort}-two-out-of-order.json, and comparisons`
    ).toEqual(sort.sort === 'merge' ? { stops: 5, comparisons: 1 } : { stops: 15, comparisons: 3 });
  });

  it.each([0, 1, 2, 3, 4, 5])(
    'shows the same on every array of %i values from -1, 0, 2',
    (length) => {
      const arrays = everyArray([-1, 0, 2], length);
      checkAll(`every array of ${length} values from -1, 0, 2`, sort, arrays);
      expect(arrays.length, `arrays of ${length} values from 3`).toBe(3 ** length);
    }
  );

  it('shows the same on every order of 5 different values', () => {
    const arrays = everyOrder([10, 20, 30, 40, 50]);
    checkAll('every order of 10, 20, 30, 40, 50', sort, arrays);
    expect(arrays.length, 'orders of 5 values').toBe(120);
  });

  // 2 to 14 values; moved so that some are negative.
  it.each(seededCases(20261227, 15, 15))(
    'shows the same on random values, seed $seed ($kind)',
    ({ seed, kind, values }) => {
      const data = values.map((value) => 7 * (value - 4));
      const difference = differenceOn(sort, data);
      expect(
        difference,
        `seed ${seed} (${kind}): sorting.c's steps should be the page's\n${difference}`
      ).toBe('');
    }
  );
});
