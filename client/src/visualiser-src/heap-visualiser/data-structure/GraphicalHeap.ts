import GraphicalDataStructure from '@/visualiser-src/common/GraphicalDataStructure';
import { injectIds } from '@/visualiser-src/common/helpers';
import { refusalToOpen } from '@/visualiser-src/common/pageProgram';
import { Documentation } from '@/visualiser-src/common/typedefs';
import HeapStepPlayer from '../animation-producer/HeapStepPlayer';
import { type HeapOperation, type HeapStep, openHeap } from '../c/heapProgram';
import { generateHeapKeys } from '../util/generateKeys';
import {
  HEAP_CAPACITY,
  type HeapOrder,
  type HeapState,
  isHeap,
  isHeapKey,
  readHeapState,
} from '../util/heapState';
import { readParsedHeapShare } from '../util/shareEncoding';
import { type HeapScene, drawHeap } from './heapScene';

const keyError = (value: unknown): RangeError =>
  new RangeError(`A heap key must be a whole number from 0 to 99, got ${String(value)}`);

const assertKeys = (keys: readonly number[]): void => {
  for (let i = 0; i < keys.length; i++) {
    if (!(i in keys)) throw new RangeError(`keys has a hole at index ${i}`);
    if (!isHeapKey(keys[i])) throw keyError(keys[i]);
  }
};

/** The array once `steps` have run on `keys`. */
const keysAfter = (steps: readonly HeapStep[], keys: readonly number[]): number[] => [
  ...(steps.at(-1)?.keys ?? keys),
];

/** The commands that change a heap's order, and the order they leave it in. */
const SWITCHES: Partial<Record<string, HeapOrder>> = { switchToMin: 'min', switchToMax: 'max' };

/** The heap page, running max_heap.c or min_heap.c for every operation. */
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

  private _scene: HeapScene;

  public constructor() {
    super();
    this._scene = drawHeap(this._items);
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

  /** Loads `keys` as a max-heap: as they stand when they are one, otherwise inserted in order. */
  public load(keys: number[]): void {
    assertKeys(keys);
    if (keys.length <= HEAP_CAPACITY && isHeap('max', keys)) {
      this.show('max', [...keys]);
      return;
    }
    this.loadKeys('max', keys);
  }

  /**
   * Inserts `keys` in order into an empty heap of `order` and draws the result. The C does the
   * inserting, so the heap is left empty in a browser that can't open it.
   */
  public loadKeys(order: HeapOrder, keys: readonly number[]): void {
    assertKeys(keys);
    if (refusalToOpen(() => openHeap(order)) !== '') {
      this.show(order, []);
      return;
    }
    const heap = openHeap(order);
    this.show(
      order,
      keys.reduce<number[]>((items, key) => keysAfter(heap.run('insert', items, key), items), [])
    );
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
    this.loadKeys(this._order, generateHeapKeys());
  }

  public snapshotState(): HeapState {
    return { order: this._order, items: this.data };
  }

  public emptyVariantState(): HeapState {
    return { order: this._order, items: [] };
  }

  /** Rebuilds from `snapshotState`, or from a share link that `decodeHeapShare` read. */
  public restoreState(state: unknown): void {
    if (readHeapState(state) !== undefined) {
      this.loadState(state);
      return;
    }
    const share = readParsedHeapShare(state);
    if (share === undefined) {
      super.restoreState(state);
      return;
    }
    switch (share.kind) {
      case 'heap':
        this.loadState(share.state);
        return;
      case 'insertInOrder':
        this.loadKeys(share.order, share.keys);
        return;
      default:
        share satisfies never;
    }
  }

  /** Every operation runs the page's C, so none can run in a browser that can't open it. */
  public validateOperation(command: string): string {
    return refusalToOpen(() => openHeap(SWITCHES[command] ?? this._order));
  }

  public insert(key: number): HeapStepPlayer {
    if (!isHeapKey(key)) throw keyError(key);
    return this.run(this._order, 'insert', key);
  }

  public pop(): HeapStepPlayer {
    return this.run(this._order, 'pop');
  }

  /** Rebuilds the keys as a heap of `order`, or does nothing when the heap is already one. */
  public rebuild(order: HeapOrder): HeapStepPlayer {
    if (order === this._order) return this.playerFor(order, 'rebuild');
    return this.run(order, 'rebuild');
  }

  public switchToMin(): HeapStepPlayer {
    return this.rebuild('min');
  }

  public switchToMax(): HeapStepPlayer {
    return this.rebuild('max');
  }

  private show(order: HeapOrder, items: number[]): void {
    this._scene = drawHeap(items);
    this._order = order;
    this._items = items;
  }

  /** Runs `operation` in the C of a heap of `order`, and plays it on the keys. */
  private run(order: HeapOrder, operation: HeapOperation, ...args: number[]): HeapStepPlayer {
    const before = this.data;
    const steps = openHeap(order).run(operation, before, ...args);
    this._scene = drawHeap(before);
    this._order = order;
    this._items = keysAfter(steps, before);
    const player = this.playerFor(order, operation);
    player.playSteps(steps);
    return player;
  }

  /** A player for the drawn heap, showing the operation's code. */
  private playerFor(order: HeapOrder, operation: HeapOperation): HeapStepPlayer {
    const player = new HeapStepPlayer(this._scene);
    player.renderCode(openHeap(order).code(operation));
    return player;
  }
}
