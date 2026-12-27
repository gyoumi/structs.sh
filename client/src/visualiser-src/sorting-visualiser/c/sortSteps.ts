import { type ArrayStep, arraySteps, type BarTone } from '../../../Services/compiler/arraySteps';
import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualOperation } from '../../../Services/debugger/wasm/visualSection';
import { mergeSteps } from './mergeSteps';
import { quickSteps } from './quickSteps';
import { addStep, barsOnly, type SortPace, type SortStep } from './sortStep';
import { elementsRead, initialValues, intVar, sortStops } from './sortStops';

export type SortingOperation =
  | 'append'
  | 'bubble_sort'
  | 'insertionSort'
  | 'selection_sort'
  | 'run_merge_sort'
  | 'run_quicksort';

const snapshot = (
  line: number,
  values: readonly number[],
  ids: readonly number[],
  tones: readonly BarTone[]
): ArrayStep => ({
  line,
  bars: values.map((value, slot) => ({ id: ids[slot], value, slot, tone: tones[slot] })),
});

type BubblePair =
  | { stage: 'idle' }
  | { stage: 'comparing'; left: number; right: number; isLast: boolean };

const bubbleSteps = (run: OperationRun, operation: VisualOperation): SortStep[] => {
  const initial = initialValues(run);
  if (initial.length === 0) return [];

  const values = [...initial];
  const ids = values.map((_, slot) => slot);
  const tones: BarTone[] = values.map(() => 'plain');
  const stops = sortStops(run, operation);
  const out: SortStep[] = [];
  const counts = { passes: 0, swaps: 0 };
  let pair: BubblePair = { stage: 'idle' };

  const emit = (line: number, pace: SortPace = 'beat', pauses = true) =>
    addStep(
      out,
      barsOnly(snapshot(line, values, ids, tones), { pace, pauses, counts: { ...counts } })
    );

  stops.forEach((stop, index) => {
    if (stop.line === 5) {
      const [left, right] = elementsRead(stop);
      const i = intVar(stop, 'i');
      const isLast = right === values.length - i - 1;
      const willSwap = stops[index + 1]?.line === 6;
      if (left === 0) counts.passes += 1;
      tones[left] = 'accent';
      tones[right] = 'accent';
      emit(5, 'easedBeat');
      if (!willSwap || isLast) {
        if (!willSwap) tones[left] = 'plain';
        if (isLast) tones[right] = 'plain';
        emit(5, 'instant');
      }
      pair = willSwap ? { stage: 'comparing', left, right, isLast } : { stage: 'idle' };
    } else if (stop.line === 6 && pair.stage === 'comparing') {
      const { left, right, isLast } = pair;
      [values[left], values[right]] = [values[right], values[left]];
      [ids[left], ids[right]] = [ids[right], ids[left]];
      [tones[left], tones[right]] = [tones[right], tones[left]];
      counts.swaps += 1;
      emit(6);
      tones[left] = 'plain';
      if (isLast) tones[right] = 'plain';
      emit(6, 'instant');
      pair = { stage: 'idle' };
    }
  });

  tones.fill('plain');
  emit(11, 'instant', false);
  return out;
};

type InsertionPass = { stage: 'idle' } | { stage: 'outer'; activeSlot: number };

const insertionSteps = (run: OperationRun, operation: VisualOperation): SortStep[] => {
  const initial = initialValues(run);
  if (initial.length === 0) return [];

  const values = [...initial];
  const ids = values.map((_, slot) => slot);
  const tones: BarTone[] = values.map(() => 'plain');
  const stops = sortStops(run, operation);
  const out: SortStep[] = [];
  let comparisons = 0;

  const emit = (line: number) =>
    addStep(out, barsOnly(snapshot(line, values, ids, tones), { counts: { comparisons } }));

  tones[0] = 'accent';
  emit(3);

  let pass: InsertionPass = { stage: 'idle' };

  const finishPass = () => {
    if (pass.stage !== 'outer') return;
    tones[pass.activeSlot] = 'accent';
    pass = { stage: 'idle' };
    emit(3);
  };

  stops.forEach((stop, index) => {
    if (stop.line === 4) {
      const slot = intVar(stop, 'i');
      pass = { stage: 'outer', activeSlot: slot };
      tones[slot] = 'compare';
      emit(4);
    } else if (stop.line === 5 && pass.stage === 'outer') {
      const next = stops[index + 1];
      if (next?.line === 6) {
        const [compared] = elementsRead(next);
        tones[compared] = 'compare';
        emit(5);
      }
    } else if (stop.line === 6 && pass.stage === 'outer') {
      const [compared] = elementsRead(stop);
      tones[compared] = 'compare';
      comparisons += 1;
      emit(6);
    } else if (stop.line === 7 && pass.stage === 'outer') {
      tones[pass.activeSlot - 1] = 'accent';
      emit(7);
    } else if (stop.line === 8 && pass.stage === 'outer') {
      const { activeSlot } = pass;
      const prev = activeSlot - 1;
      [values[prev], values[activeSlot]] = [values[activeSlot], values[prev]];
      [ids[prev], ids[activeSlot]] = [ids[activeSlot], ids[prev]];
      tones[prev] = 'compare';
      tones[activeSlot] = 'accent';
      pass = { stage: 'outer', activeSlot: prev };
      emit(8);
    } else if (stop.line === 3) {
      finishPass();
    }
  });

  finishPass();

  tones.fill('plain');
  emit(11);
  return out;
};

type SelectionRound =
  | { stage: 'idle' }
  | { stage: 'scanning'; roundI: number; minIndex: number; bufferedCompare: number | null }
  | { stage: 'awaitingFinish'; roundI: number; minIndex: number; swapped: boolean };

const selectionSteps = (run: OperationRun, operation: VisualOperation): SortStep[] => {
  const initial = initialValues(run);
  if (initial.length === 0) return [barsOnly({ line: 10, bars: [] }, { pace: 'instant' })];

  const values = [...initial];
  const ids = values.map((_, slot) => slot);
  const tones: BarTone[] = values.map(() => 'plain');
  const stops = sortStops(run, operation);
  const out: SortStep[] = [];

  const emit = (line: number) => addStep(out, barsOnly(snapshot(line, values, ids, tones)));

  let round: SelectionRound = { stage: 'idle' };

  const finishRound = () => {
    if (round.stage !== 'awaitingFinish') return;
    tones[round.roundI] = 'accent';
    if (round.swapped) tones[round.minIndex] = 'plain';
    round = { stage: 'idle' };
    emit(2);
  };

  stops.forEach((stop, index) => {
    if (stop.line === 3) {
      const i = intVar(stop, 'i');
      round = { stage: 'scanning', roundI: i, minIndex: i, bufferedCompare: null };
      tones[i] = 'pointer';
      emit(3);
    } else if (stop.line === 5 && round.stage === 'scanning') {
      if (round.bufferedCompare !== null) tones[round.bufferedCompare] = 'plain';
      const j = intVar(stop, 'j');
      tones[j] = 'compare';
      emit(5);
      round = {
        ...round,
        bufferedCompare: stops[index + 1]?.line === 6 ? null : j,
      };
    } else if (stop.line === 6 && round.stage === 'scanning') {
      const j = intVar(stop, 'j');
      tones[round.minIndex] = 'plain';
      tones[j] = 'pointer';
      round = { ...round, minIndex: j, bufferedCompare: null };
      emit(6);
    } else if (stop.line === 8 && round.stage === 'scanning') {
      if (round.bufferedCompare !== null) tones[round.bufferedCompare] = 'plain';
      const { roundI, minIndex } = round;
      const swapped = roundI !== minIndex;
      if (swapped) {
        tones[roundI] = 'pointer';
        tones[minIndex] = 'pointer';
        [values[roundI], values[minIndex]] = [values[minIndex], values[roundI]];
        [ids[roundI], ids[minIndex]] = [ids[minIndex], ids[roundI]];
      }
      round = { stage: 'awaitingFinish', roundI, minIndex, swapped };
      emit(8);
    } else if (stop.line === 2) {
      finishRound();
    }
  });

  finishRound();

  tones.fill('accent');
  emit(10);
  tones.fill('plain');
  emit(10);
  return out;
};

/**
 * Turns a run of `sorting.c` into the steps today's sorting page shows, using
 * the special cases in sections 22 and 23 of docs/structs-compiler.md.
 */
export const sortSteps = (run: OperationRun, operation: VisualOperation): SortStep[] => {
  if (!('returned' in run.end)) return [];
  const name = operation.function as SortingOperation;
  switch (name) {
    case 'bubble_sort':
      return bubbleSteps(run, operation);
    case 'insertionSort':
      return insertionSteps(run, operation);
    case 'selection_sort':
      return selectionSteps(run, operation);
    case 'run_merge_sort':
      return mergeSteps(run, operation);
    case 'run_quicksort':
      return quickSteps(run, operation);
    case 'append':
      return arraySteps(run, operation).map((step) => barsOnly(step));
    default:
      throw new Error(`sorting.c has no steps for ${name satisfies never}.`);
  }
};
