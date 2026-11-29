import { runHeapStepLog } from '@/Services/challenges/challenges';
import type { HeapOp, HeapOrder } from '@/Services/challenges/challenges';
import GraphicalDataStructure from '@/visualiser-src/common/GraphicalDataStructure';
import { injectIds } from '@/visualiser-src/common/helpers';
import { Documentation } from '@/visualiser-src/common/typedefs';
import HeapAnimationProducer from '../animation-producer/HeapAnimationProducer';
import { generateHeapKeys } from '../util/generateKeys';
import { HEAP_CAPACITY, type HeapState, readHeapState } from '../util/heapState';
import { createHeapScene, drawHeap } from './HeapCanvas';

/** A binary min-heap or max-heap of up to 15 keys whose operations run in challenges.wasm. */
export default class GraphicalHeap extends GraphicalDataStructure {
  private static documentation: Documentation = injectIds({
    insert: {
      args: ['value'],
      description: 'Insert a key and sift it up',
    },
    pop: {
      args: [],
      description: 'Remove the root and sift the last key down',
    },
    switchToMin: {
      args: [],
      description: 'Rebuild the keys as a min-heap',
      menu: 'hidden',
    },
    switchToMax: {
      args: [],
      description: 'Rebuild the keys as a max-heap',
      menu: 'hidden',
    },
  });

  private _order: HeapOrder = 'max';

  private _items: number[] = [];

  public constructor() {
    super();
    drawHeap(this._items);
  }

  public get documentation(): Documentation {
    return GraphicalHeap.documentation;
  }

  public get order(): HeapOrder {
    return this._order;
  }

  public get data(): number[] {
    return [...this._items];
  }

  /** Inserts `values` in order into an empty max-heap and draws the result. */
  public load(values: number[]): void {
    this.loadKeys('max', values);
  }

  /** Inserts `keys` in order into an empty heap of `order` and draws the result. */
  public loadKeys(order: HeapOrder, keys: readonly number[]): void {
    let items: number[] = [];
    keys.forEach((key) => {
      items = runHeapStepLog({
        order,
        capacity: HEAP_CAPACITY,
        items,
        op: { kind: 'insert', key },
      }).items;
    });
    this.show(order, items);
  }

  /** Draws exactly `state`, throwing without changing anything when it isn't a valid heap. */
  public loadState(state: unknown): void {
    const valid = readHeapState(state);
    if (valid === undefined) {
      throw new TypeError(
        `Expected a heap: an order and at most ${HEAP_CAPACITY} keys from 0 to 99 that form a heap of that order.`
      );
    }
    this.show(valid.order, valid.items);
  }

  public generate(): void {
    this.load(generateHeapKeys());
  }

  public snapshotState(): HeapState {
    return { order: this._order, items: this.data };
  }

  public restoreState(state: unknown): void {
    if (readHeapState(state) !== undefined) {
      this.loadState(state);
      return;
    }
    super.restoreState(state);
  }

  public insert(value: number): HeapAnimationProducer {
    return this.run({ kind: 'insert', key: value }, this._order);
  }

  public pop(): HeapAnimationProducer {
    return this.run({ kind: 'pop' }, this._order);
  }

  /** Rebuilds the keys as a heap of `order`, or does nothing when the heap is already one. */
  public rebuild(order: HeapOrder): HeapAnimationProducer {
    if (order === this._order) {
      return new HeapAnimationProducer(createHeapScene(this._items), order, { kind: 'rebuild' });
    }
    return this.run({ kind: 'rebuild' }, order);
  }

  public switchToMin(): HeapAnimationProducer {
    return this.rebuild('min');
  }

  public switchToMax(): HeapAnimationProducer {
    return this.rebuild('max');
  }

  private show(order: HeapOrder, items: number[]): void {
    this._order = order;
    this._items = items;
    drawHeap(items);
  }

  private run(op: HeapOp, order: HeapOrder): HeapAnimationProducer {
    const before = this.data;
    const result = runHeapStepLog({ order, capacity: HEAP_CAPACITY, items: before, op });
    this._order = order;
    this._items = [...result.items];
    const producer = new HeapAnimationProducer(createHeapScene(before), order, op);
    producer.playSteps(result.steps);
    return producer;
  }
}
