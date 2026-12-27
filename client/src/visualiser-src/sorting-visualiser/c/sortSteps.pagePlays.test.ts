// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { PAGE_SORTS } from '@/test/sortStage';
import {
  describeWholeStep,
  firstDifference,
  type SettledStep,
  stopsOf,
} from '@/test/sortStepNotation';
import { formatArray, seededCases } from '@/test/sortingParity';
import { playOnPage } from '@/test/sortingPlay';
import { stubSvgLayout } from '@/test/svgLayout';
import { openSorting } from './sortingProgram';

// Plays the hand-written page's sorts beside sorting.c on arrays the recordings
// don't hold, and compares every "Next step" stop: the line, each bar (which
// one it is, its place, row, colours and fading), the pointers, the trace, and
// the counts so far.

stubSvgLayout();

const describeStop = (step: SettledStep, counts: Record<string, number>) =>
  `${describeWholeStep(step)} | counts so far: ${JSON.stringify(counts)}`;

/** The first stop where sorting.c shows something else than the page, or '' when there's none. */
const differenceOn = ({ sort, fn }: (typeof PAGE_SORTS)[number], data: number[]) => {
  const page = playOnPage(sort, data).map(({ step, counts }) => describeStop(step, counts));
  const compiled = stopsOf(openSorting().run(fn, data)).map((step) =>
    describeStop(step, step.counts)
  );
  const difference = firstDifference(page, compiled);
  return difference === '' ? '' : `${fn} on ${formatArray(data)}: ${difference}`;
};

const SHOWN_DIFFERENCES = 3;

const checkAll = (what: string, sort: (typeof PAGE_SORTS)[number], arrays: number[][]) => {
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

describe.each(PAGE_SORTS)("$fn beside the page's $sort sort", (sort) => {
  it('reads a play off the page', () => {
    const stops = playOnPage(sort.sort, [20, 10]);
    expect(
      { stops: stops.length, counts: stops.at(-1)?.counts },
      `the page's ${sort.sort} sort on [20, 10]: stops as recorded in ${sort.sort}-two-out-of-order.json, and counts worked by hand`
    ).toEqual(
      {
        bubble: { stops: 5, counts: { passes: 1, swaps: 1 } },
        insertion: { stops: 7, counts: { comparisons: 1 } },
        selection: { stops: 7, counts: {} },
        merge: { stops: 5, counts: { comparisons: 1 } },
        quick: { stops: 15, counts: { comparisons: 3 } },
      }[sort.sort]
    );
  });

  it.each([0, 1, 2, 3, 4])('shows the same on every array of %i values from -1, 0, 2', (length) => {
    const arrays = everyArray([-1, 0, 2], length);
    checkAll(`every array of ${length} values from -1, 0, 2`, sort, arrays);
    expect(arrays.length, `arrays of ${length} values from 3`).toBe(3 ** length);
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

// The two that recurse have more cases to get wrong than the other three.
describe.each(PAGE_SORTS.filter(({ sort }) => sort === 'merge' || sort === 'quick'))(
  "$fn beside the page's $sort sort, on 5 values",
  (sort) => {
    it('shows the same on every array of 5 values from -1, 0, 2', () => {
      const arrays = everyArray([-1, 0, 2], 5);
      checkAll('every array of 5 values from -1, 0, 2', sort, arrays);
      expect(arrays.length, 'arrays of 5 values from 3').toBe(243);
    });

    it('shows the same on every order of 5 different values', () => {
      const arrays = everyOrder([10, 20, 30, 40, 50]);
      checkAll('every order of 10, 20, 30, 40, 50', sort, arrays);
      expect(arrays.length, 'orders of 5 values').toBe(120);
    });
  }
);
