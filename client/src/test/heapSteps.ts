import type { HeapStep } from '@/visualiser-src/heap-visualiser/c/heapProgram';
import { type HeapOrder, isHeap } from '@/visualiser-src/heap-visualiser/util/heapState';
import { type HeapOp, heapAnswer } from './heapModel';
import { stopsFor } from './heapRun';

/** A step as failures show it: `line 9: compareParent index 1 parent 0 | [50, 30]`. */
const describeHeapStep = ({ line, keys, kind, ...fields }: HeapStep): string =>
  [
    `line ${line}: ${[kind, ...Object.entries(fields).flat()].join(' ')}`,
    `[${keys.join(', ')}]`,
  ].join(' | ');

export const describeHeapSteps = (steps: readonly HeapStep[]): string =>
  steps.length === 0 ? '  (no steps)' : steps.map((s) => `  ${describeHeapStep(s)}`).join('\n');

export const callText = (order: HeapOrder, op: HeapOp, start: readonly number[]): string =>
  `openHeap('${order}').run('${op.kind}', [${start.join(', ')}]${op.kind === 'insert' ? `, ${op.key}` : ''})`;

/** Every array of up to `most` keys from `keys` that is a heap of `order`. */
export const everyHeap = (order: HeapOrder, keys: readonly number[], most: number): number[][] => {
  const longer = (heaps: number[][]) =>
    heaps
      .flatMap((heap) => keys.map((key) => [...heap, key]))
      .filter((items) => isHeap(order, items));
  return Array.from({ length: most })
    .reduce<number[][][]>((levels) => [...levels, longer(levels[levels.length - 1])], [[[]]])
    .flat();
};

/**
 * The steps `openHeap(order).run` should give for `op` on `start`: heapModel.ts's, each with the line section 26 of
 * docs/structs-compiler.md gives it and the array after it, replayed from the steps.
 */
export const expectedSteps = (order: HeapOrder, op: HeapOp, start: readonly number[]): HeapStep[] =>
  stopsFor(op.kind, start, heapAnswer(order, start, op).events).map(({ step, line, items }) => ({
    ...step,
    line,
    keys: items,
  }));
