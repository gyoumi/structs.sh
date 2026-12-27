import type { Step } from '../debugger/wasm/recorder';
import type { OperationRun } from '../debugger/wasm/session';
import type { VisualOperation } from '../debugger/wasm/visualSection';
import { codeLines, isOnlyClosingBrace } from './runCalls';

export type BarTone = 'plain' | 'accent' | 'compare' | 'pointer' | 'danger';

export type DrawnBar = {
  /** Stable bar identity from initial slot 0..n-1, preserved across swaps. */
  id: number;
  value: number;
  /** Slot in the row, from 0. */
  slot: number;
  tone: BarTone;
};

export type ArrayStep = {
  /** The line of the operation's `code` to highlight, from 1. */
  line: number;
  bars: DrawnBar[];
};

type ArrayStop = {
  line: number;
  text: string;
  step: Step;
  afterValues: readonly number[];
};

const readStops = (run: OperationRun, operation: VisualOperation): ArrayStop[] => {
  const lines = codeLines(operation);
  // A closing brace isn't a stop. Left in, it would hide a write between it and the next stop.
  const own = run.steps.flatMap((step) => {
    const code = lines.get(step.line);
    return code === undefined || isOnlyClosingBrace(code.text) ? [] : [{ ...code, step }];
  });
  const finalValues = run.array ?? run.steps.at(-1)?.array?.values;
  return own.map((stop, index): ArrayStop => {
    const nextValues =
      own[index + 1]?.step.array?.values ?? finalValues ?? stop.step.array?.values ?? [];
    return { ...stop, afterValues: nextValues };
  });
};

const barsOf = (
  values: readonly number[],
  ids: readonly number[],
  highlighted: ReadonlySet<number>,
  tone: BarTone
): DrawnBar[] =>
  values.map((value, slot) => ({
    id: ids[slot],
    value,
    slot,
    tone: highlighted.has(slot) ? tone : 'plain',
  }));

const changedIndices = (before: readonly number[], after: readonly number[]): number[] => {
  const indices: number[] = [];
  const length = Math.max(before.length, after.length);
  for (let i = 0; i < length; i += 1) {
    if (before[i] !== after[i]) indices.push(i);
  }
  return indices;
};

/**
 * Turns any `//@structs array(...)` operation's run into the steps to draw:
 * highlights array reads in `'compare'`, swaps and writes in `'accent'`, and
 * ends with one resting `'plain'` step.
 */
export const arraySteps = (run: OperationRun, operation: VisualOperation): ArrayStep[] => {
  if (!('returned' in run.end)) return [];
  const initial = run.steps.find((step) => step.array !== undefined)?.array?.values;
  if (initial === undefined || initial.length === 0) return [];

  const stops = readStops(run, operation);
  let values = [...initial];
  let ids = values.map((_, slot) => slot);
  let nextId = ids.length;
  const emitted: ArrayStep[] = [];

  stops.forEach((stop) => {
    const after = stop.afterValues;
    const changed = changedIndices(values, after);
    if (changed.length > 0) {
      if (
        changed.length === 2 &&
        values.length === after.length &&
        values[changed[0]] === after[changed[1]] &&
        values[changed[1]] === after[changed[0]]
      ) {
        const [a, b] = changed;
        const nextIds = [...ids];
        [nextIds[a], nextIds[b]] = [nextIds[b], nextIds[a]];
        ids = nextIds;
      } else if (after.length !== ids.length) {
        const nextIds = ids.slice(0, after.length);
        while (nextIds.length < after.length) {
          nextIds.push(nextId);
          nextId += 1;
        }
        ids = nextIds;
      }
      values = [...after];
      emitted.push({ line: stop.line, bars: barsOf(values, ids, new Set(changed), 'accent') });
    } else {
      const reads = stop.step.array?.reads ?? [];
      if (reads.length > 0) {
        emitted.push({ line: stop.line, bars: barsOf(values, ids, new Set(reads), 'compare') });
      }
    }
  });

  const lastEmitted = emitted.at(-1);
  if (lastEmitted === undefined) return [];
  if (lastEmitted.bars.every((bar) => bar.tone === 'plain')) return emitted;

  const endStop = stops.at(-1);
  const restLine = endStop && /\breturn\b/.test(endStop.text) ? endStop.line : lastEmitted.line;
  return [...emitted, { line: restLine, bars: barsOf(values, ids, new Set(), 'plain') }];
};
