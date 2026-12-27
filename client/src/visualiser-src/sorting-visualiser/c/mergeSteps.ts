import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualOperation } from '../../../Services/debugger/wasm/visualSection';
import { addStep, type SortBar, type SortStep } from './sortStep';
import { elementsRead, initialValues, intVar, sortStops } from './sortStops';

/** Merge sort's steps on the page (M1 to M6 in section 23 of docs/structs-compiler.md). */
export const mergeSteps = (run: OperationRun, operation: VisualOperation): SortStep[] => {
  const out: SortStep[] = [];
  const bars = initialValues(run).map(
    (value, slot): SortBar => ({
      id: slot,
      value,
      slot,
      row: 'top',
      tone: 'plain',
      label: 'plain',
      faded: false,
    })
  );
  /** The bars as `arr` holds them. One that was copied to `tmp` stays here until line 24. */
  const arr = [...bars];
  /** The bars in the second row, by slot. */
  const below: SortBar[] = [];

  const paint = (bar: SortBar, tone: SortBar['tone']) => {
    bar.tone = tone;
    bar.label = tone;
  };
  let comparisons = 0;
  const emit = (line: number, pauses = true) => {
    const inRow = (row: SortBar['row']) =>
      bars
        .filter((bar) => bar.row === row)
        .sort((a, b) => a.slot - b.slot)
        .map((bar) => ({ ...bar }));
    addStep(out, {
      line,
      bars: [...inRow('top'), ...inRow('below')],
      pointers: [],
      trace: null,
      pace: 'beat',
      pauses,
      counts: { comparisons },
    });
  };

  const stops = sortStops(run, operation);
  stops.forEach((stop, index) => {
    switch (stop.line) {
      case 10:
        arr
          .slice(intVar(stop, 'low'), intVar(stop, 'high') + 1)
          .forEach((bar) => paint(bar, 'compare'));
        emit(1);
        return;
      case 13:
        comparisons += 1;
        elementsRead(stop).forEach((slot) => paint(arr[slot], 'pointer'));
        emit(stops[index + 1]?.line === 14 ? 13 : 15);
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

  return out;
};
