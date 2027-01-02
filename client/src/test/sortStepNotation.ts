import type { SortBar, SortStep } from '@/visualiser-src/sorting-visualiser/c/sortStep';

// Sorting steps written the way e2e/support/sorting-view.ts writes the page's
// drawing (describeBar, describeView), and what is true of every step's bars.

/** What a step shows once it has settled, without how it is played. */
export type SettledStep = Omit<SortStep, 'pace' | 'pauses' | 'counts'>;

/** The steps "Next step" stops at, which the recordings hold: those that pause, and the last one. */
export const stopsOf = (steps: SortStep[]): SortStep[] =>
  steps.filter(({ pauses }, index) => pauses || index === steps.length - 1);

export type DrawnLine = {
  line: number | null;
  drawing: { top: string; below: string; pointers: string };
};

const formatBar = ({ value, tone, label, faded }: SortBar) => {
  const marks = [
    ...(tone === 'plain' ? [] : [tone]),
    ...(label === tone ? [] : [`label ${label}`]),
    ...(faded ? ['grey'] : []),
  ];
  return marks.length === 0 ? `${value}` : `${value}[${marks.join(' ')}]`;
};

/** A row's places left to right, `·` for an empty one and `+` between bars in the same place. */
const formatRow = (bars: SortBar[], places: number) => {
  const slots = bars.map((bar) => bar.slot);
  const first = Math.min(0, ...slots);
  const last = Math.max(places - 1, ...slots);
  return Array.from({ length: last - first + 1 }, (_, index) => {
    const here = bars.filter((bar) => bar.slot === first + index);
    return here.length === 0 ? '·' : here.map(formatBar).join('+');
  }).join(' ');
};

export const formatSortStep = ({ line, bars, pointers }: SettledStep): DrawnLine => {
  const below = bars.filter((bar) => bar.row === 'below');
  return {
    line,
    drawing: {
      top: formatRow(
        bars.filter((bar) => bar.row === 'top'),
        bars.length
      ),
      below: below.length === 0 ? '' : formatRow(below, bars.length),
      pointers: pointers.map(({ tone, slot }) => `${tone}@${slot}`).join(' '),
    },
  };
};

export const describeDrawn = ({ line, drawing: { top, below, pointers } }: DrawnLine) =>
  [
    `line ${line}: ${top}`,
    ...(below ? [`below: ${below}`] : []),
    ...(pointers ? [`pointers: ${pointers}`] : []),
  ].join(' | ');

/** The first step two plays differ at, expected against actual, or '' when they're the same. */
export const firstDifference = (expected: string[], actual: string[]): string => {
  const index = Array.from({ length: Math.max(expected.length, actual.length) }).findIndex(
    (_, i) => expected[i] !== actual[i]
  );
  if (index === -1) return '';
  return [
    `${expected.length} steps expected, ${actual.length} actual; the first difference is step ${index + 1}:`,
    `  before   ${expected[index - 1] ?? '(start)'}`,
    `  expected ${expected[index] ?? '(no step)'}`,
    `  actual   ${actual[index] ?? '(no step)'}`,
  ].join('\n');
};

const describeTrace = ({ trace }: SettledStep): string[] => {
  if (trace === null) return [];
  const { pivot, comparison } = trace;
  if (comparison === undefined) return [`pivot ${pivot}`];
  const { left, op, right, result, tone } = comparison;
  return [`pivot ${pivot}: ${left} ${op} ${right} ${result} ${tone}`];
};

/**
 * A step with everything it says but the bars' ids: `line 6: 1[accent] 2[accent] | swaps 1`,
 * then its pace and `no pause`, for one that isn't a beat that pauses.
 */
export const describeStep = (step: SortStep): string =>
  [
    describeDrawn(formatSortStep(step)),
    ...describeTrace(step),
    ...Object.entries(step.counts).map(([name, count]) => `${name} ${count}`),
    ...(step.pace === 'beat' ? [] : [`${step.pace} pace`]),
    ...(step.pauses ? [] : ['no pause']),
  ].join(' | ');

/** Whether a step shows the array and nothing else. */
export const isResting = ({ bars, pointers, trace }: SettledStep): boolean =>
  pointers.length === 0 &&
  trace === null &&
  bars.every(
    (bar) => bar.row === 'top' && bar.tone === 'plain' && bar.label === 'plain' && !bar.faded
  );

/**
 * What is wrong with a step's bars for a sort that started on `data`: each
 * starting bar is there once with its value, in slot order with the top row
 * first, and no two share a place.
 */
export const barProblems = (bars: SortBar[], data: number[]): string[] => {
  const ids = bars.map((bar) => bar.id).sort((a, b) => a - b);
  const places = bars.map((bar) => (bar.row === 'top' ? 0 : data.length) + bar.slot);
  return [
    ...(ids.length === data.length && ids.every((id, index) => id === index)
      ? []
      : [`ids should be 0 to ${data.length - 1} once each, got ${ids}`]),
    ...bars
      .filter((bar) => bar.value !== data[bar.id])
      .map((bar) => `bar ${bar.id} should keep its value ${data[bar.id]}, got ${bar.value}`),
    ...bars
      .filter((bar) => bar.slot < 0 || bar.slot >= data.length)
      .map((bar) => `bar ${bar.id} is outside the row, at ${bar.slot}`),
    ...(places.every((place, index) => index === 0 || places[index - 1] < place)
      ? []
      : [
          `bars should be in slot order, top row first, one to a place, got ${bars.map((bar) => `${bar.row} ${bar.slot}`)}`,
        ]),
  ];
};
