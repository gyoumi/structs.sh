import type { BarTone, DrawnBar } from '../../../Services/compiler/arraySteps';
import type { StepTrace } from '../../common/AnimationProducer';

export type SortBar = DrawnBar & {
  /** The second row is where merge sort puts the values it merges. */
  row: 'top' | 'below';
  /** The colour of the number under the bar. */
  label: BarTone;
  /** Faded out, as quick sort does to the bars outside the range it works on. */
  faded: boolean;
};

export type SortPointer = { name: 'i' | 'j'; slot: number; tone: BarTone };

/** How long a step takes: a beat, as long as a pointer's move, or as long as one of quick sort's comparisons. */
export type SortPace = 'beat' | 'pointers' | 'comparison';

export type SortStep = {
  /** The line of the operation's `code` to highlight, from 1. */
  line: number;
  /** In slot order, top row first. */
  bars: SortBar[];
  /** Quick sort's two pointers, `i` first, or none. A slot can be one past either end of the row. */
  pointers: SortPointer[];
  /** Quick sort's pivot while it partitions, and the comparison this step makes. */
  trace: StepTrace | null;
  pace: SortPace;
  /** Whether stepping stops after the step. If not, the next one follows on by itself. */
  pauses: boolean;
  /** What the sort has counted by the end of the step, such as `comparisons`. */
  counts: Record<string, number>;
};

/** Whether the step shows the array and nothing else: every bar plain, in the top row and not faded. */
export const isAtRest = ({ bars, pointers, trace }: SortStep): boolean =>
  pointers.length === 0 &&
  trace === null &&
  bars.every(
    ({ row, tone, label, faded }) =>
      row === 'top' && tone === 'plain' && label === 'plain' && !faded
  );

const isSameBar = (a: SortBar, b: SortBar): boolean =>
  a.id === b.id &&
  a.slot === b.slot &&
  a.row === b.row &&
  a.tone === b.tone &&
  a.label === b.label &&
  a.faded === b.faded;

/**
 * Adds a step that keeps the bars it has in common with the step before. A long
 * array takes thousands of steps that each change a bar or two, and a copy of
 * every bar for each would fill the page's memory.
 */
export const addStep = (steps: SortStep[], step: SortStep): void => {
  const before = steps.at(-1)?.bars ?? [];
  const bars = step.bars.map((bar, index) => {
    const old = before[index];
    return old !== undefined && isSameBar(old, bar) ? old : bar;
  });
  const unchanged =
    bars.length === before.length && bars.every((bar, index) => bar === before[index]);
  steps.push({ ...step, bars: unchanged ? before : bars });
};
