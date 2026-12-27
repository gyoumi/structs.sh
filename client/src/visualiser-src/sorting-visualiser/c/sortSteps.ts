import { type ArrayStep, arraySteps, type BarTone } from '../../../Services/compiler/arraySteps';
import { codeLines, isOnlyClosingBrace } from '../../../Services/compiler/runCalls';
import type { Step } from '../../../Services/debugger/wasm/recorder';
import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualOperation } from '../../../Services/debugger/wasm/visualSection';

export type SortingOperation = 'append' | 'bubble_sort' | 'insertionSort' | 'selection_sort';

type OwnStop = { line: number; step: Step };

const ownStops = (run: OperationRun, operation: VisualOperation): OwnStop[] => {
  const lines = codeLines(operation);
  return run.steps
    .filter((step) => step.function === operation.function)
    .flatMap((step): OwnStop[] => {
      const code = lines.get(step.line);
      if (code === undefined || isOnlyClosingBrace(code.text)) return [];
      return [{ line: code.line, step }];
    });
};

const initialValues = (run: OperationRun): readonly number[] =>
  run.steps.find((step) => step.array !== undefined)?.array?.values ?? run.array ?? [];

const intVar = (step: Step, name: string): number => {
  const value = step.variables[name]?.value;
  return typeof value === 'number' ? value : -1;
};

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

const bubbleSteps = (run: OperationRun, operation: VisualOperation): ArrayStep[] => {
  const initial = initialValues(run);
  if (initial.length === 0) return [];

  const values = [...initial];
  const ids = values.map((_, slot) => slot);
  const tones: BarTone[] = values.map(() => 'plain');
  const stops = ownStops(run, operation);
  const out: ArrayStep[] = [];
  let pair: BubblePair = { stage: 'idle' };

  stops.forEach((stop, index) => {
    if (stop.line === 5) {
      const reads = stop.step.array?.reads ?? [];
      const j = intVar(stop.step, 'j');
      const left = reads[0] ?? j;
      const right = reads[1] ?? left + 1;
      const i = intVar(stop.step, 'i');
      const isLast = right === values.length - i - 1;
      const willSwap = stops[index + 1]?.line === 6;
      tones[left] = 'accent';
      tones[right] = 'accent';
      out.push(snapshot(5, values, ids, tones));
      if (!willSwap || isLast) {
        if (!willSwap) tones[left] = 'plain';
        if (isLast) tones[right] = 'plain';
        out.push(snapshot(5, values, ids, tones));
      }
      pair = willSwap ? { stage: 'comparing', left, right, isLast } : { stage: 'idle' };
    } else if (stop.line === 6 && pair.stage === 'comparing') {
      const { left, right, isLast } = pair;
      [values[left], values[right]] = [values[right], values[left]];
      [ids[left], ids[right]] = [ids[right], ids[left]];
      [tones[left], tones[right]] = [tones[right], tones[left]];
      out.push(snapshot(6, values, ids, tones));
      tones[left] = 'plain';
      if (isLast) tones[right] = 'plain';
      out.push(snapshot(6, values, ids, tones));
      pair = { stage: 'idle' };
    }
  });

  tones.fill('plain');
  out.push(snapshot(11, values, ids, tones));
  return out;
};

type InsertionPass = { stage: 'idle' } | { stage: 'outer'; activeSlot: number };

const insertionSteps = (run: OperationRun, operation: VisualOperation): ArrayStep[] => {
  const initial = initialValues(run);
  if (initial.length === 0) return [];

  const values = [...initial];
  const ids = values.map((_, slot) => slot);
  const tones: BarTone[] = values.map(() => 'plain');
  const stops = ownStops(run, operation);
  const out: ArrayStep[] = [];

  tones[0] = 'accent';
  out.push(snapshot(3, values, ids, tones));

  let pass: InsertionPass = { stage: 'idle' };

  const finishPass = () => {
    if (pass.stage !== 'outer') return;
    tones[pass.activeSlot] = 'accent';
    pass = { stage: 'idle' };
    out.push(snapshot(3, values, ids, tones));
  };

  stops.forEach((stop, index) => {
    if (stop.line === 4) {
      const slot = stop.step.array?.reads[0] ?? intVar(stop.step, 'i');
      pass = { stage: 'outer', activeSlot: slot };
      tones[slot] = 'compare';
      out.push(snapshot(4, values, ids, tones));
    } else if (stop.line === 5 && pass.stage === 'outer') {
      const next = stops[index + 1];
      if (next?.line === 6) {
        const compared = next.step.array?.reads[0] ?? pass.activeSlot - 1;
        tones[compared] = 'compare';
        out.push(snapshot(5, values, ids, tones));
      }
    } else if (stop.line === 6 && pass.stage === 'outer') {
      const compared = stop.step.array?.reads[0] ?? pass.activeSlot - 1;
      tones[compared] = 'compare';
      out.push(snapshot(6, values, ids, tones));
    } else if (stop.line === 7 && pass.stage === 'outer') {
      tones[pass.activeSlot - 1] = 'accent';
      out.push(snapshot(7, values, ids, tones));
    } else if (stop.line === 8 && pass.stage === 'outer') {
      const { activeSlot } = pass;
      const prev = activeSlot - 1;
      [values[prev], values[activeSlot]] = [values[activeSlot], values[prev]];
      [ids[prev], ids[activeSlot]] = [ids[activeSlot], ids[prev]];
      tones[prev] = 'compare';
      tones[activeSlot] = 'accent';
      pass = { stage: 'outer', activeSlot: prev };
      out.push(snapshot(8, values, ids, tones));
    } else if (stop.line === 3) {
      finishPass();
    }
  });

  finishPass();

  tones.fill('plain');
  out.push(snapshot(11, values, ids, tones));
  return out;
};

type SelectionRound =
  | { stage: 'idle' }
  | { stage: 'scanning'; roundI: number; minIndex: number; bufferedCompare: number | null }
  | { stage: 'awaitingFinish'; roundI: number; minIndex: number; swapped: boolean };

const selectionSteps = (run: OperationRun, operation: VisualOperation): ArrayStep[] => {
  const initial = initialValues(run);
  if (initial.length === 0) return [{ line: 10, bars: [] }];

  const values = [...initial];
  const ids = values.map((_, slot) => slot);
  const tones: BarTone[] = values.map(() => 'plain');
  const stops = ownStops(run, operation);
  const out: ArrayStep[] = [];

  let round: SelectionRound = { stage: 'idle' };

  const finishRound = () => {
    if (round.stage !== 'awaitingFinish') return;
    tones[round.roundI] = 'accent';
    if (round.swapped) tones[round.minIndex] = 'plain';
    round = { stage: 'idle' };
    out.push(snapshot(2, values, ids, tones));
  };

  stops.forEach((stop, index) => {
    if (stop.line === 3) {
      const i = intVar(stop.step, 'i');
      round = { stage: 'scanning', roundI: i, minIndex: i, bufferedCompare: null };
      tones[i] = 'pointer';
      out.push(snapshot(3, values, ids, tones));
    } else if (stop.line === 5 && round.stage === 'scanning') {
      if (round.bufferedCompare !== null) tones[round.bufferedCompare] = 'plain';
      const j = stop.step.array?.reads[0] ?? intVar(stop.step, 'j');
      tones[j] = 'compare';
      out.push(snapshot(5, values, ids, tones));
      round = {
        ...round,
        bufferedCompare: stops[index + 1]?.line === 6 ? null : j,
      };
    } else if (stop.line === 6 && round.stage === 'scanning') {
      const j = intVar(stop.step, 'j');
      tones[round.minIndex] = 'plain';
      tones[j] = 'pointer';
      round = { ...round, minIndex: j, bufferedCompare: null };
      out.push(snapshot(6, values, ids, tones));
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
      out.push(snapshot(8, values, ids, tones));
    } else if (stop.line === 2) {
      finishRound();
    }
  });

  finishRound();

  tones.fill('accent');
  out.push(snapshot(10, values, ids, tones));
  tones.fill('plain');
  out.push(snapshot(10, values, ids, tones));
  return out;
};

/**
 * Turns a run of `sorting.c` into the steps today's sorting page shows, using
 * the special cases documented in section 22 of docs/structs-compiler.md.
 */
export const sortSteps = (run: OperationRun, operation: VisualOperation): ArrayStep[] => {
  if (!('returned' in run.end)) return [];
  switch (operation.function) {
    case 'bubble_sort':
      return bubbleSteps(run, operation);
    case 'insertionSort':
      return insertionSteps(run, operation);
    case 'selection_sort':
      return selectionSteps(run, operation);
    default:
      return arraySteps(run, operation);
  }
};
