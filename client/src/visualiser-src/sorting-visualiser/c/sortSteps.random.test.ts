import { describe, expect, it } from 'vitest';
import { tallyOf } from '@/test/sortCounts';
import { PAGE_SORTS, type PageSort } from '@/test/sortStage';
import { barProblems, describeStep, isResting } from '@/test/sortStepNotation';
import { formatArray, seededCases } from '@/test/sortingParity';
import { openSorting } from './sortingProgram';
import type { SortBar, SortStep } from './sortStep';

// What section 25 of docs/structs-compiler.md says of every step of a sort,
// checked on many arrays: how the sort ends, how many steps each line has, what
// it has counted, and what the bars and pointers show on each line. The exact
// steps of short arrays are in sortSteps.test.ts.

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

/** Of 2 to 5 values, and 80 random ones of 2 to 14, moved so that some are negative. */
const ARRAYS: number[][] = [
  ...[2, 3, 4].flatMap((length) => everyArray([-1, 0, 2], length)),
  ...everyOrder([10, 20, 30, 40, 50]),
  ...seededCases(20261230, 40, 40).map(({ values }) => values.map((value) => 7 * (value - 4))),
];

/** The colours of the bars from place `from` to place `to`. */
const tones = (bars: SortBar[], from = 0, to = bars.length - 1) =>
  bars.filter(({ slot }) => slot >= from && slot <= to).map(({ tone }) => tone);

const all = (found: string[], tone: string) => found.every((one) => one === tone);
const count = (found: string[], tone: string) => found.filter((one) => one === tone).length;

/** A rule for the steps on some lines of a sort: what it says, and whether a step keeps it. */
type Rule = { lines: number[]; says: string; holds: (step: SortStep, last: SortStep) => boolean };

const pairOf = (tone: string, others: string[]) => (step: SortStep) => {
  const found = tones(step.bars);
  return count(found, tone) === 2 && found.every((one) => one === tone || others.includes(one));
};

const RULES: Record<PageSort, Rule[]> = {
  bubble: [
    {
      lines: [5],
      says: 'two bars next to each other are accent and the rest plain',
      holds: (step) =>
        pairOf('accent', ['plain'])(step) &&
        tones(step.bars).lastIndexOf('accent') - tones(step.bars).indexOf('accent') === 1,
    },
    {
      lines: [6],
      says: 'the bars that swapped keep their colour, unless it is the end',
      holds: (step) => isResting(step) || pairOf('accent', ['plain'])(step),
    },
  ],
  insertion: [
    {
      lines: [3],
      says: 'the sorted part is accent and the rest plain, unless it is the end',
      holds: ({ bars }) => {
        const sorted = count(tones(bars), 'accent');
        return all(tones(bars, 0, sorted - 1), 'accent') && all(tones(bars, sorted), 'plain');
      },
    },
    {
      lines: [4, 7, 8],
      says: 'one bar is compare',
      holds: ({ bars }) => count(tones(bars), 'compare') === 1,
    },
    { lines: [6], says: 'two bars are compare', holds: pairOf('compare', ['accent', 'plain']) },
  ],
  selection: [
    {
      lines: [3, 6],
      says: 'one bar is pointer and none compare',
      holds: ({ bars }) =>
        count(tones(bars), 'pointer') === 1 && count(tones(bars), 'compare') === 0,
    },
    {
      lines: [5],
      says: 'one bar is pointer and one compare',
      holds: ({ bars }) =>
        count(tones(bars), 'pointer') === 1 && count(tones(bars), 'compare') === 1,
    },
    {
      lines: [8],
      says: 'two bars are pointer and none compare',
      holds: pairOf('pointer', ['accent', 'plain']),
    },
    {
      lines: [2],
      says: 'the sorted part is accent and the rest plain, unless it is the end',
      holds: ({ bars }) => {
        const sorted = count(tones(bars), 'accent');
        return all(tones(bars, 0, sorted - 1), 'accent') && all(tones(bars, sorted), 'plain');
      },
    },
  ],
  merge: [
    {
      lines: [10],
      says: 'the range to merge is compare, the rest plain, and all are in the first row',
      holds: ({ bars }) => {
        const found = tones(bars);
        const [from, to] = [found.indexOf('compare'), found.lastIndexOf('compare')];
        return (
          to > from &&
          all(found.slice(from, to + 1), 'compare') &&
          count(found, 'plain') === found.length - (to - from + 1) &&
          bars.every(({ row }) => row === 'top')
        );
      },
    },
    {
      lines: [13],
      says: 'two bars are pointer',
      holds: ({ bars }) => count(tones(bars), 'pointer') === 2,
    },
    {
      lines: [14, 16, 19, 20],
      says: 'one more bar is in the second row, and all of those are accent',
      holds: ({ bars }, last) => {
        const below = bars.filter(({ row }) => row === 'below');
        return (
          below.length === last.bars.filter(({ row }) => row === 'below').length + 1 &&
          below.every(({ tone }) => tone === 'accent')
        );
      },
    },
    {
      lines: [24],
      says: 'the leftmost bar of the second row is up, in the same place and plain, without a pause',
      holds: ({ bars, pauses }, last) => {
        const first = last.bars.find(({ row }) => row === 'below');
        const now = bars.find(({ id }) => id === first?.id);
        return now?.row === 'top' && now.tone === 'plain' && now.slot === first?.slot && !pauses;
      },
    },
  ],
  quick: [
    {
      lines: [6, 7],
      says: 'the bars between the pointers, and only those, are not faded, and faded ones have plain numbers',
      holds: ({ bars, pointers: [i, j], trace }) =>
        trace === null &&
        i.tone === 'pointer' &&
        j.tone === 'danger' &&
        bars.every(
          ({ slot, faded, label }) =>
            faded === (slot < i.slot || slot > j.slot) && (!faded || label === 'plain')
        ),
    },
    {
      lines: [7],
      says: 'every bar left of the range is accent',
      holds: ({ bars, pointers: [i] }) => all(tones(bars, 0, i.slot - 1), 'accent'),
    },
    {
      lines: [16],
      says: 'every bar of the range but the pivot is pointer if it is not larger than the pivot, or danger',
      holds: ({ bars, trace }) => {
        const [pivot, ...range] = bars.filter(({ faded }) => !faded);
        return (
          pivot.tone === 'compare' &&
          pivot.value === trace?.pivot &&
          range.every(({ value, tone }) => tone === (value > trace.pivot ? 'danger' : 'pointer'))
        );
      },
    },
    {
      lines: [21],
      says: 'every bar that is not faded is plain',
      holds: ({ bars }) => bars.every(({ faded, tone }) => faded || tone === 'plain'),
    },
    {
      lines: [5, 11, 12, 14, 15, 16, 17, 19, 20, 21],
      says: 'the fading is as in the step before',
      holds: ({ bars }, last) => {
        const faded = (step: SortBar[]) => step.map((bar) => (bar.faded ? 'f' : '-')).join('');
        return faded(bars) === faded(last.bars);
      },
    },
  ],
};

const linesOf = (steps: SortStep[]) => {
  const lines: Record<number, number> = {};
  steps.forEach(({ line }) => {
    lines[line] = (lines[line] ?? 0) + 1;
  });
  return lines;
};

const START: Omit<SortStep, 'bars'> = {
  line: 0,
  pointers: [],
  trace: null,
  pace: 'beat',
  pauses: true,
  counts: {},
};

/** The array before the sort, as a step. */
const startOf = (data: number[]): SortStep => ({
  ...START,
  bars: data.map((value, id) => ({
    id,
    value,
    slot: id,
    tone: 'plain',
    row: 'top',
    label: 'plain',
    faded: false,
  })),
});

/** What each step gets wrong by itself or after the one before. */
const stepProblems = (sort: PageSort, data: number[], steps: SortStep[]): string[] =>
  steps.flatMap((step, index) => {
    const last = steps[index - 1] ?? startOf(data);
    const broken = RULES[sort].filter(
      ({ lines, holds }) => lines.includes(step.line) && !holds(step, last)
    );
    const fell = Object.keys(last.counts).filter((name) => step.counts[name] < last.counts[name]);
    return [
      ...barProblems(step.bars, data),
      ...broken.map(({ says }) => `it should be that ${says}`),
      ...fell.map((name) => `${name} went down`),
      ...(describeStep(step) === describeStep(last) ? ['nothing changed'] : []),
    ].map(
      (problem) =>
        `step ${index + 1}, ${describeStep(step)}: ${problem}; the step before: ${describeStep(last)}`
    );
  });

/** The first arrays `problemsOn` finds something wrong with, and what. */
const firstProblems = (fn: string, problemsOn: (data: number[]) => string[]): string[] =>
  ARRAYS.flatMap((data) =>
    problemsOn(data)
      .slice(0, 1)
      .map((problem) => `${fn} on ${formatArray(data)}: ${problem}`)
  ).slice(0, 3);

const compare = (what: string, expected: unknown, actual: unknown) => {
  const [want, got] = [JSON.stringify(expected), JSON.stringify(actual)];
  return want === got ? [] : [`${what} should be ${want}, got ${got}`];
};

describe.each(PAGE_SORTS)('$fn on every short array and 80 random ones', ({ sort, fn }) => {
  it('ends with the values in order and at rest', () => {
    const found = firstProblems(fn, (data) => {
      const last = openSorting().run(fn, data).at(-1)!;
      const sorted = [...data].sort((a, b) => a - b);
      return [
        ...compare(
          'the last values',
          sorted,
          last.bars.map(({ value }) => value)
        ),
        ...(isResting(last) ? [] : [`the last step isn't at rest: ${describeStep(last)}`]),
      ];
    });
    expect(found, `${fn}: arrays it doesn't end sorted and at rest on`).toEqual([]);
  });

  it('is at rest at the end only, but for bars that have all gone back up', () => {
    const found = firstProblems(fn, (data) =>
      openSorting()
        .run(fn, data)
        .slice(0, -1)
        .filter((step) => isResting(step) && !(sort === 'merge' && step.line === 24))
        .map((step) => `at rest before the end: ${describeStep(step)}`)
    );
    expect(found, `${fn}: arrays with a step that shows only the array before the end`).toEqual([]);
  });

  it('has as many steps on each line as the algorithm does things there, and counts what it counts', () => {
    const found = firstProblems(fn, (data) => {
      const steps = openSorting().run(fn, data);
      const { lines, counts } = tallyOf(sort, data);
      return [
        ...compare('steps on each line', lines, linesOf(steps)),
        ...compare('what it counted by the end', counts, steps.at(-1)!.counts),
      ];
    });
    expect(
      found,
      `${fn}: arrays with too many or few steps, or a wrong count, against a plain version of the sort`
    ).toEqual([]);
  });

  it('keeps every bar, changes something at every step, and shows what each line should', () => {
    const found = firstProblems(fn, (data) =>
      stepProblems(sort, data, openSorting().run(fn, data))
    );
    expect(found, `${fn}: arrays with a step that breaks a rule of section 25`).toEqual([]);
  });

  it('gives each kind of step its pace, and only merge sort’s line 24 follows on by itself', () => {
    const found = firstProblems(fn, (data) =>
      openSorting()
        .run(fn, data)
        .flatMap(({ line, pace, pauses, trace }) => {
          const isPointers = [5, 6, 12, 14, 15, 19].includes(line);
          const quickPace = trace?.comparison ? 'comparison' : isPointers ? 'pointers' : 'beat';
          return [
            ...compare(`the pace on line ${line}`, sort === 'quick' ? quickPace : 'beat', pace),
            ...compare(`whether line ${line} pauses`, !(sort === 'merge' && line === 24), pauses),
          ];
        })
    );
    expect(found, `${fn}: arrays with a step at the wrong pace or pause`).toEqual([]);
  });
});

it('checks 237 short arrays and 80 random ones', () => {
  expect(
    ARRAYS.length,
    'arrays: 9 + 27 + 81 from three values, 120 orders of five, and 80 random'
  ).toBe(317);
});

it('shares the bars that stay the same between steps, so a long array fits in memory', () => {
  const data = Array.from({ length: 200 }, (_, index) => index);
  const steps = openSorting().run('run_quicksort', data);
  const bars = new Set(steps.flatMap((step) => step.bars));
  expect(
    bars.size,
    `run_quicksort on 200 sorted values: its ${steps.length} steps should share all but a few bars each, not hold ${steps.length * data.length} of their own`
  ).toBeLessThan(steps.length * 3);
});
