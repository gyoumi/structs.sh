import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualOperation } from '../../../Services/debugger/wasm/visualSection';
import type { SortBar, SortStep } from './sortStep';
import { elementsRead, initialValues, intVar, sortStops } from './sortStops';

/** Merge sort's steps on the page (M1 to M6 in section 23 of docs/structs-compiler.md). */
export const mergeSteps = (run: OperationRun, operation: VisualOperation): SortStep[] => {
  const out: SortStep[] = [];
  /** The bars as `arr` holds them. One that was copied to `tmp` stays here until line 24. */
  const arr = initialValues(run).map(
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
  /** The bars in the second row, by slot. */
  const below: SortBar[] = [];

  const paint = (bar: SortBar, tone: SortBar['tone']) => {
    bar.tone = tone;
    bar.label = tone;
  };
  const emit = (line: number) => {
    const inRow = (row: SortBar['row']) =>
      arr
        .filter((bar) => bar.row === row)
        .sort((a, b) => a.slot - b.slot)
        .map((bar) => ({ ...bar }));
    out.push({ line, bars: [...inRow('top'), ...inRow('below')], pointers: [], trace: null });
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
        break;
      }
      default:
    }
  });

  if (out.length > 0) emit(24);
  return out;
};
