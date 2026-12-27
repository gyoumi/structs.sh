import { intVar } from '../../../Services/compiler/codeStops';
import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualOperation } from '../../../Services/debugger/wasm/visualSection';
import { barsStep, endingAtRest, inSlots, paint, startingBars, swapBars } from './sortBars';
import { addStep, type SortStep } from './sortStep';
import { sortStops } from './sortStops';

/** Selection sort's steps on the page. The bars in `accent` are the ones sorted so far. */
export const selectionSteps = (run: OperationRun, operation: VisualOperation): SortStep[] => {
  const out: SortStep[] = [];
  const bars = startingBars(run);
  const emit = (line: number) => addStep(out, barsStep(line, inSlots(bars), {}));
  const plainFrom = (slot: number) => bars.slice(slot).forEach((bar) => paint(bar, 'plain'));

  const stops = sortStops(run, operation);
  stops.forEach((stop) => {
    switch (stop.line) {
      case 2: {
        // The first time here, no round has been played.
        if (out.length === 0) return;
        const placed = intVar(stop, 'i');
        plainFrom(placed);
        paint(bars[placed], 'accent');
        emit(2);
        return;
      }
      case 3:
        paint(bars[intVar(stop, 'i')], 'pointer');
        emit(3);
        return;
      case 5: {
        const i = intVar(stop, 'i');
        plainFrom(i);
        paint(bars[intVar(stop, 'min_index')], 'pointer');
        paint(bars[intVar(stop, 'j')], 'compare');
        emit(5);
        return;
      }
      case 6:
        paint(bars[intVar(stop, 'min_index')], 'plain');
        paint(bars[intVar(stop, 'j')], 'pointer');
        emit(6);
        return;
      case 8: {
        const i = intVar(stop, 'i');
        const smallest = intVar(stop, 'min_index');
        if (smallest === i) return;
        plainFrom(i);
        paint(bars[i], 'pointer');
        paint(bars[smallest], 'pointer');
        swapBars(bars, i, smallest);
        emit(8);
        break;
      }
      default:
    }
  });

  return endingAtRest(out, stops, bars, {});
};
