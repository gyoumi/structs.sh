import { intVar } from '../../../Services/compiler/codeStops';
import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualOperation } from '../../../Services/debugger/wasm/visualSection';
import { barsStep, endingAtRest, inSlots, paint, startingBars, swapBars } from './sortBars';
import { addStep, type SortStep } from './sortStep';
import { sortStops } from './sortStops';

/** Insertion sort's steps on the page. The bars in `accent` are the ones sorted so far. */
export const insertionSteps = (run: OperationRun, operation: VisualOperation): SortStep[] => {
  const out: SortStep[] = [];
  const bars = startingBars(run);
  const counts = { comparisons: 0 };
  const emit = (line: number) => addStep(out, barsStep(line, inSlots(bars), counts));

  const stops = sortStops(run, operation);
  if (bars.length < 2) return endingAtRest(out, stops, bars, counts);

  /** Where the value being placed is. The first is in place from the start. */
  let placing = 0;
  stops.forEach((stop) => {
    switch (stop.line) {
      case 3:
        paint(bars[placing], 'accent');
        emit(3);
        return;
      case 4:
        placing = intVar(stop, 'i');
        paint(bars[placing], 'compare');
        emit(4);
        return;
      case 6:
        paint(bars[placing - 1], 'compare');
        counts.comparisons += 1;
        emit(6);
        return;
      case 7:
        paint(bars[placing - 1], 'accent');
        emit(7);
        return;
      case 8:
        swapBars(bars, placing - 1, placing);
        paint(bars[placing], 'accent');
        placing -= 1;
        emit(8);
        break;
      default:
    }
  });

  return endingAtRest(out, stops, bars, counts);
};
