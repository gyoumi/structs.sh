import type { HeapOrder } from '@/Services/crumbs/crumbs';
import { type PageProgram, pageProgram } from '../../common/pageProgram';
import { HEAP_CAPACITY } from '../util/heapState';
import type { HeapStep } from './heapStep';
import { type HeapOperation, heapSteps } from './heapSteps';
import maxHeapWasm from './max_heap.c?session';
import minHeapWasm from './min_heap.c?session';

export type { HeapOperation, HeapStep };

/** Its `run` runs a heap operation on the array whose values are given, whether they are a heap or not. */
export type HeapProgram = PageProgram<HeapOperation, HeapStep>;

const openerOf = (file: string, wasm: Uint8Array<ArrayBuffer>): (() => HeapProgram) =>
  pageProgram({
    file,
    wasm,
    build(values) {
      if (values.length > HEAP_CAPACITY) {
        throw new RangeError(`A heap holds at most ${HEAP_CAPACITY} keys, got ${values.length}`);
      }
      return values.map((value) => ['append', value]);
    },
    stepsFor({ array }) {
      if (array === null) throw new Error(`${file} has no array annotation.`);
      return heapSteps;
    },
  });

const OPENERS: Record<HeapOrder, () => HeapProgram> = {
  max: openerOf('max_heap.c', maxHeapWasm),
  min: openerOf('min_heap.c', minHeapWasm),
};

/** Opens the C of a heap of `order` the first time it's asked for. Throws if the browser can't, and the next call tries again. */
export const openHeap = (order: HeapOrder): HeapProgram => OPENERS[order]();
