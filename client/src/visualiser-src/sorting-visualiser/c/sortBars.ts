import type { BarTone } from '../../../Services/compiler/arraySteps';
import type { CodeStop } from '../../../Services/compiler/codeStops';
import type { OperationRun } from '../../../Services/debugger/wasm/session';
import { isAtRest, type SortBar, type SortStep } from './sortStep';

/** A bar while a sort's steps are worked out. Its slot is its place in the list it is kept in. */
export type Bar = Omit<SortBar, 'slot'>;

/** The array as the sort starts, every bar plain and in the top row. */
export const startingBars = (run: OperationRun): Bar[] => {
  const values = run.steps.find((step) => step.array !== undefined)?.array?.values;
  return (values ?? run.array ?? []).map((value, id) => ({
    id,
    value,
    row: 'top',
    tone: 'plain',
    label: 'plain',
    faded: false,
  }));
};

/** A copy of the bars, each with its slot. */
export const inSlots = (bars: readonly Bar[]): SortBar[] =>
  bars.map((bar, slot) => ({ ...bar, slot }));

export const paint = (bar: Bar, tone: BarTone, label = tone): void => {
  bar.tone = tone;
  bar.label = label;
};

export const swapBars = (bars: Bar[], a: number, b: number): void => {
  [bars[a], bars[b]] = [bars[b], bars[a]];
};

/** A step that only shows bars. It pauses after a beat. */
export const barsStep = (
  line: number,
  bars: SortBar[],
  counts: Record<string, number>
): SortStep => ({
  line,
  bars,
  pointers: [],
  trace: null,
  pace: 'beat',
  pauses: true,
  counts: { ...counts },
});

const STOPS_THE_RUN = /\b(?:break|return)\b/;

/**
 * The steps, with one more in which every bar is plain and nothing else is
 * shown, unless they already end that way. `bars` and `counts` are as the sort
 * left them.
 */
export const endingAtRest = (
  steps: readonly SortStep[],
  stops: readonly CodeStop[],
  bars: readonly Bar[],
  counts: Record<string, number>
): SortStep[] => {
  const last = steps.at(-1);
  if (last !== undefined && isAtRest(last)) return [...steps];
  const end = stops.at(-1);
  if (end === undefined) throw new Error('The sort ran none of the lines the page shows.');
  const line = last === undefined || STOPS_THE_RUN.test(end.text) ? end.line : last.line;
  const resting = inSlots(bars).map(
    (bar): SortBar => ({ ...bar, row: 'top', tone: 'plain', label: 'plain', faded: false })
  );
  return [...steps, barsStep(line, resting, counts)];
};
