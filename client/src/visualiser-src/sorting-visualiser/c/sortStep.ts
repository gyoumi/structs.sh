import type { ArrayStep, BarTone, DrawnBar } from '../../../Services/compiler/arraySteps';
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

export type SortStep = {
  /** The line of the operation's `code` to highlight, from 1. */
  line: number;
  /** In slot order, top row first. */
  bars: SortBar[];
  /** Quick sort's two pointers, `i` first, or none. A slot can be one past either end of the row. */
  pointers: SortPointer[];
  /** Quick sort's pivot while it partitions, and the comparison this step makes. */
  trace: StepTrace | null;
};

/** A step that only draws bars in the top row. */
export const barsOnly = ({ line, bars }: ArrayStep): SortStep => ({
  line,
  bars: bars.map((bar) => ({ ...bar, row: 'top', label: bar.tone, faded: false })),
  pointers: [],
  trace: null,
});
