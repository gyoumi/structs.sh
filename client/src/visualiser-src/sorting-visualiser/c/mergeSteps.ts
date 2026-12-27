import { intVar } from '../../../Services/compiler/codeStops';
import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualOperation } from '../../../Services/debugger/wasm/visualSection';
import { type Bar, barsStep, endingAtRest, paint, startingBars } from './sortBars';
import { addStep, type SortBar, type SortStep } from './sortStep';
import { elementsRead, sortStops } from './sortStops';

/** Merge sort's steps on the page. */
export const mergeSteps = (run: OperationRun, operation: VisualOperation): SortStep[] => {
  const out: SortStep[] = [];
  const bars = startingBars(run).map((bar, slot): SortBar => ({ ...bar, slot }));
  /** The bars as `arr` holds them. One that was copied to `tmp` stays here until line 24. */
  const arr = [...bars];
  /** The bars in the second row, by slot. */
  const below: SortBar[] = [];

  const counts = { comparisons: 0 };
  const inRow = (row: Bar['row']) =>
    bars
      .filter((bar) => bar.row === row)
      .sort((a, b) => a.slot - b.slot)
      .map((bar) => ({ ...bar }));
  const emit = (line: number, pauses = true) =>
    addStep(out, {
      ...barsStep(line, [...inRow('top'), ...inRow('below')], counts),
      pauses,
    });

  const stops = sortStops(run, operation);
  stops.forEach((stop) => {
    switch (stop.line) {
      case 10:
        arr
          .slice(intVar(stop, 'low'), intVar(stop, 'high') + 1)
          .forEach((bar) => paint(bar, 'compare'));
        emit(10);
        return;
      case 13:
        counts.comparisons += 1;
        elementsRead(stop).forEach((slot) => paint(arr[slot], 'pointer'));
        emit(13);
        return;
      case 14:
      case 16:
      case 19:
      case 20: {
        // The loops on 19 and 20 don't always have a value left to copy.
        const copied = stop.step.array?.reads ?? [];
        const place = intVar(stop, 'low') + intVar(stop, 'k');
        copied.forEach((from, nth) => {
          const bar = arr[from];
          bar.row = 'below';
          bar.slot = place + nth;
          below[bar.slot] = bar;
          paint(bar, 'accent');
          emit(stop.line);
        });
        return;
      }
      case 24: {
        const slot = intVar(stop, 'left');
        const bar = below[slot];
        bar.row = 'top';
        paint(bar, 'plain');
        arr[slot] = bar;
        emit(24, false);
        break;
      }
      default:
    }
  });

  return endingAtRest(out, stops, arr, counts);
};
