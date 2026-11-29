import type { HeapOp, HeapOrder, HeapStep } from '@/Services/challenges/challenges';
import { insertCodeSnippet, popCodeSnippet, rebuildCodeSnippet } from './codeSnippets';

type OpKind = HeapOp['kind'];

/** The C function shown in the code panel for each operation on a heap of `order`. */
export const snippetFor = (kind: OpKind, order: HeapOrder): string => {
  if (kind === 'insert') return insertCodeSnippet(order);
  if (kind === 'pop') return popCodeSnippet(order);
  return rebuildCodeSnippet(order);
};

/** The line a sift-up stops on: the `break` after a failed comparison, otherwise the loop's end. */
const siftUpEndLine = (lastCompareSwapped: boolean | null): number =>
  lastCompareSwapped === false ? 13 : 16;

/**
 * The 1-indexed line of `snippetFor(kind, order)` that `step` runs.
 * `lastCompareSwapped` is the `swap` of the last comparison, or null before any.
 */
export const lineForStep = (
  kind: OpKind,
  step: HeapStep,
  lastCompareSwapped: boolean | null
): number => {
  switch (step.kind) {
    case 'heapFull':
    case 'empty':
    case 'startRebuild':
      return 3;
    case 'takeRoot':
      return 5;
    case 'append':
      return 6;
    case 'poppedLast':
      return 8;
    case 'compareParent':
      return 9;
    case 'moveLastToRoot':
      return 10;
    case 'compareChildren':
      return 18;
    case 'swap':
      return kind === 'pop' ? 19 : 10;
    case 'settled':
      return kind === 'pop' ? 25 : siftUpEndLine(lastCompareSwapped);
    case 'reinserted':
      return siftUpEndLine(lastCompareSwapped);
    case 'rebuilt':
    default:
      return 17;
  }
};
