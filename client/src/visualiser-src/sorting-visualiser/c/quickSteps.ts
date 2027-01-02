import type { BarTone } from '../../../Services/compiler/arraySteps';
import { intVar } from '../../../Services/compiler/codeStops';
import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualOperation } from '../../../Services/debugger/wasm/visualSection';
import type { StepComparison } from '../../common/AnimationProducer';
import { barsStep, endingAtRest, inSlots, paint, startingBars, swapBars } from './sortBars';
import { addStep, type SortPace, type SortPointer, type SortStep } from './sortStep';
import { elementsRead, sortStops } from './sortStops';

/** Quick sort's steps on the page. */
export const quickSteps = (run: OperationRun, operation: VisualOperation): SortStep[] => {
  const out: SortStep[] = [];
  const bars = startingBars(run);
  let pointers: Record<SortPointer['name'], Omit<SortPointer, 'name'>> | null = null;
  let pivot: number | null = null;

  const counts = { comparisons: 0 };

  const emit = (line: number, pace: SortPace = 'beat', comparison?: StepComparison) =>
    addStep(out, {
      ...barsStep(line, inSlots(bars), counts),
      pointers:
        pointers === null
          ? []
          : [
              { name: 'i', ...pointers.i },
              { name: 'j', ...pointers.j },
            ],
      trace: pivot === null ? null : { pivot, ...(comparison && { comparison }) },
      pace,
    });

  /** Colours the bars from `from` up to but not including `to`. */
  const paintRange = (from: number, to: number, tone: BarTone, label = tone) =>
    bars.slice(from, to).forEach((bar) => paint(bar, tone, label));
  const movePointer = (name: SortPointer['name'], slot: number) => {
    if (pointers !== null) pointers = { ...pointers, [name]: { ...pointers[name], slot } };
  };
  const pointAt = (lo: number, hi: number) => {
    pointers = { i: { slot: lo, tone: 'pointer' }, j: { slot: hi, tone: 'danger' } };
  };
  const focusOn = (lo: number, hi: number) => {
    bars.forEach((bar, slot) => {
      bar.faded = slot < lo || slot > hi;
    });
    pointAt(lo, hi);
  };
  const compare = (line: number, slot: number, comparison: StepComparison) => {
    paint(bars[slot], comparison.tone);
    counts.comparisons += 1;
    emit(line, 'comparison', comparison);
  };
  /** One of partition's one-line loops: each element it compares, with the pointer's moves between. */
  const scan = (
    line: number,
    name: SortPointer['name'],
    slots: readonly number[],
    comparisonWith: (value: number) => StepComparison
  ) =>
    slots.forEach((slot, nth) => {
      if (nth > 0) {
        movePointer(name, slot);
        emit(line, 'pointers');
      }
      compare(line, slot, comparisonWith(bars[slot].value));
    });

  const stops = sortStops(run, operation);
  stops.forEach((stop) => {
    const int = (name: string) => intVar(stop, name);
    switch (stop.line) {
      case 5:
        pointAt(int('lo'), int('hi'));
        emit(5, 'pointers');
        return;
      case 6:
        focusOn(int('lo'), int('i') - 1);
        emit(6, 'pointers');
        return;
      case 7:
        focusOn(int('i') + 1, int('hi'));
        paintRange(0, int('i') + 1, 'accent', 'plain');
        emit(7);
        return;
      case 11: {
        const lo = int('lo');
        pivot = bars[lo].value;
        paint(bars[lo], 'compare');
        emit(11);
        return;
      }
      case 12:
        movePointer('i', int('lo') + 1);
        emit(12, 'pointers');
        return;
      case 14: {
        const v = int('v');
        scan(14, 'i', elementsRead(stop), (value) => ({
          left: value,
          op: '<=',
          right: v,
          result: value <= v,
          tone: 'pointer',
        }));
        return;
      }
      case 15: {
        const v = int('v');
        scan(15, 'j', elementsRead(stop), (value) => ({
          left: v,
          op: '<',
          right: value,
          result: v < value,
          tone: 'danger',
        }));
        return;
      }
      case 16: {
        const met = int('i');
        if (met !== int('j')) return;
        const larger = bars[met].value > int('v') ? met : met + 1;
        paintRange(int('lo') + 1, larger, 'pointer');
        paintRange(larger, int('hi') + 1, 'danger');
        emit(16);
        return;
      }
      case 17:
        swapBars(bars, int('i'), int('j'));
        emit(17);
        return;
      case 19: {
        const [slot] = elementsRead(stop);
        const { value } = bars[slot];
        const v = int('v');
        const result = value < v;
        compare(19, slot, { left: value, op: '<', right: v, result, tone: 'compare' });
        movePointer('j', result ? slot : slot - 1);
        emit(19, 'pointers');
        return;
      }
      case 20:
        if (int('lo') === int('j')) return;
        swapBars(bars, int('lo'), int('j'));
        emit(20);
        return;
      case 21:
        paintRange(int('lo'), int('hi') + 1, 'plain');
        emit(21);
        pivot = null;
        break;
      default:
    }
  });

  return endingAtRest(out, stops, bars, counts);
};
