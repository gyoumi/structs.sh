import { type ArrayStep, arraySteps } from '../../../Services/compiler/arraySteps';
import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualOperation } from '../../../Services/debugger/wasm/visualSection';
import { bubbleSteps } from './bubbleSteps';
import { insertionSteps } from './insertionSteps';
import { mergeSteps } from './mergeSteps';
import { quickSteps } from './quickSteps';
import { selectionSteps } from './selectionSteps';
import { barsStep } from './sortBars';
import type { SortStep } from './sortStep';

export type SortingOperation =
  | 'append'
  | 'bubble_sort'
  | 'insertionSort'
  | 'selection_sort'
  | 'run_merge_sort'
  | 'run_quicksort';

const topRow = ({ line, bars }: ArrayStep): SortStep =>
  barsStep(
    line,
    bars.map((bar) => ({ ...bar, row: 'top', label: bar.tone, faded: false })),
    {}
  );

/**
 * Turns a run of `sorting.c` into the steps the sorting page shows, as section
 * 25 of docs/structs-compiler.md lists them.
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
      return arraySteps(run, operation).map(topRow);
    default:
      throw new Error(`sorting.c has no steps for ${name satisfies never}.`);
  }
};
