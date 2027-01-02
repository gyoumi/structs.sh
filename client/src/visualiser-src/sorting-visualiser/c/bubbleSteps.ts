import { intVar } from '../../../Services/compiler/codeStops';
import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualOperation } from '../../../Services/debugger/wasm/visualSection';
import { barsStep, endingAtRest, inSlots, paint, startingBars, swapBars } from './sortBars';
import { addStep, type SortStep } from './sortStep';
import { elementsRead, sortStops } from './sortStops';

/** Bubble sort's steps on the page. */
export const bubbleSteps = (run: OperationRun, operation: VisualOperation): SortStep[] => {
  const out: SortStep[] = [];
  const bars = startingBars(run);
  const counts = { passes: 0, swaps: 0 };
  const emit = (line: number) => addStep(out, barsStep(line, inSlots(bars), counts));

  const stops = sortStops(run, operation);
  stops.forEach((stop) => {
    switch (stop.line) {
      case 5: {
        const compared = elementsRead(stop);
        if (intVar(stop, 'j') === 0) counts.passes += 1;
        bars.forEach((bar, slot) => paint(bar, compared.includes(slot) ? 'accent' : 'plain'));
        emit(5);
        return;
      }
      case 6: {
        const j = intVar(stop, 'j');
        swapBars(bars, j, j + 1);
        counts.swaps += 1;
        emit(6);
        break;
      }
      default:
    }
  });

  return endingAtRest(out, stops, bars, counts);
};
