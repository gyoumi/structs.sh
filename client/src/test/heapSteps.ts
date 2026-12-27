import type { HeapOp, HeapOrder, HeapRunResult } from '@/Services/crumbs/crumbs';
import type { HeapStep } from '@/visualiser-src/heap-visualiser/c/heapProgram';
import { isHeap } from '@/visualiser-src/heap-visualiser/util/heapState';
import { lineForStep, nextLastComparison } from '@/visualiser-src/heap-visualiser/util/stepLines';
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
 * The steps `heapSteps` should give for a run the Rust heap logged: each of the log's steps without what the page
 * doesn't use, the line the page marked for it from that log, and the array after it, replayed from the log.
 */
export const stepsFromRust = (
  kind: HeapOp['kind'],
  start: readonly number[],
  { steps }: HeapRunResult
): HeapStep[] => {
  const replayed = stopsFor(kind, start, steps);
  let last: Parameters<typeof lineForStep>[2] = 'none';
  return steps.map((logged, index): HeapStep => {
    last = nextLastComparison(last, logged);
    const at = { line: lineForStep(kind, logged, last), keys: replayed[index].items };
    switch (logged.kind) {
      case 'append':
        return { ...at, kind: 'append', key: logged.key, index: logged.index };
      case 'compareParent':
        return { ...at, kind: 'compareParent', index: logged.index, parent: logged.parent };
      case 'compareChildren': {
        const { index: i, left, right, best } = logged;
        return { ...at, kind: 'compareChildren', index: i, left, right, best };
      }
      case 'swap':
        return { ...at, kind: 'swap', parent: logged.parent, child: logged.child };
      case 'settled':
      case 'reinserted':
        return { ...at, kind: logged.kind, index: logged.index };
      case 'takeRoot':
      case 'moveLastToRoot':
      case 'poppedLast':
      case 'startRebuild':
      case 'rebuilt':
      case 'empty':
      case 'heapFull':
        return { ...at, kind: logged.kind };
      default:
        return logged satisfies never;
    }
  });
};
