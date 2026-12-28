import GraphicalDataStructure from '@/visualiser-src/common/GraphicalDataStructure';
import { injectIds } from '@/visualiser-src/common/helpers';
import { refusalToOpen } from '@/visualiser-src/common/pageProgram';
import { Documentation } from '@/visualiser-src/common/typedefs';
import HashTableAnimationProducer from '../animation-producer/HashTableAnimationProducer';
import { type HashOperation, type HashTableStep, openHashTable } from '../c/hashTableProgram';
import type { HashSlot, ProbingStrategy } from '../c/hashTableStep';
import { generateCollidingKeys } from '../util/generateKeys';
import { isHashSlotList, isProbingTableState, type ProbingTableState } from '../util/probingState';
import { HASH_TABLE_CAPACITY, isHashKey } from '../util/shareEncoding';
import { drawHashTable } from './HashTableCanvas';

const emptySlots = (): HashSlot[] =>
  Array.from({ length: HASH_TABLE_CAPACITY }, () => ({ kind: 'empty' }));

const copySlots = (slots: readonly HashSlot[]): HashSlot[] => slots.map((slot) => ({ ...slot }));

/** What is saved of `slots`: a linear table is its bare slots, and the others name their strategy. */
const stateFor = (strategy: ProbingStrategy, slots: HashSlot[]): HashSlot[] | ProbingTableState =>
  strategy === 'linear' ? slots : { strategy, slots };

const assertKey = (key: number): void => {
  if (!isHashKey(key)) {
    throw new RangeError(
      `A hash table key must be a whole number from 0 to 99, got ${String(key)}`
    );
  }
};

/** The table once `steps` have run on `slots`. */
const slotsAfter = (
  steps: readonly HashTableStep[],
  slots: readonly HashSlot[]
): readonly HashSlot[] => steps.at(-1)?.slots ?? slots;

/** The bucket the key hashes to, which the pointer starts under. */
const homeOf = ([first]: readonly HashTableStep[]): number =>
  first?.kind === 'computeHash' ? first.index : 0;

/** A hash table of 11 buckets, running its probing strategy's C for every operation. */
export default class GraphicalHashTable extends GraphicalDataStructure {
  private static documentation: Documentation = injectIds({
    insert: {
      args: ['value'],
      description: 'Insert a key, probing past full buckets',
    },
    search: {
      args: ['value'],
      description: 'Search for a key',
    },
    delete: {
      args: ['value'],
      description: 'Delete a key, leaving a DEL tombstone',
    },
  });

  private _slots: HashSlot[] = emptySlots();

  private strategy: ProbingStrategy = 'linear';

  public constructor() {
    super();
    drawHashTable(this._slots);
  }

  public get documentation(): Documentation {
    return GraphicalHashTable.documentation;
  }

  public get slots(): HashSlot[] {
    return copySlots(this._slots);
  }

  public get data(): number[] {
    return this._slots.flatMap((slot) => (slot.kind === 'occupied' ? [slot.key] : []));
  }

  /** Inserts `values` in order into an empty linear-probing table and draws the result. */
  public load(values: number[]): void {
    this.loadKeys(values, 'linear');
  }

  /** The C does the inserting, so the table is left empty in a browser that can't open it. */
  private loadKeys(keys: number[], strategy: ProbingStrategy): void {
    keys.forEach(assertKey);
    if (refusalToOpen(() => openHashTable(strategy)) !== '') {
      this.loadSlots(emptySlots(), strategy);
      return;
    }
    const table = openHashTable(strategy);
    this.loadSlots(
      keys.reduce<readonly HashSlot[]>(
        (slots, key) => slotsAfter(table.run('insert', slots, key), slots),
        emptySlots()
      ),
      strategy
    );
  }

  /** Draws exactly `slots`, keeping tombstones, as a table probed by `strategy`. */
  public loadSlots(slots: readonly HashSlot[], strategy: ProbingStrategy = 'linear'): void {
    if (slots.length !== HASH_TABLE_CAPACITY) {
      throw new Error(`A hash table has ${HASH_TABLE_CAPACITY} slots, got ${slots.length}.`);
    }
    drawHashTable(slots);
    this._slots = copySlots(slots);
    this.strategy = strategy;
  }

  public snapshotState(): HashSlot[] | ProbingTableState {
    return stateFor(this.strategy, this.slots);
  }

  /** An empty table of the same strategy, so Clear and New keep it. */
  public emptyVariantState(): HashSlot[] | ProbingTableState {
    return stateFor(this.strategy, emptySlots());
  }

  public restoreState(state: unknown): void {
    if (isProbingTableState(state)) {
      this.loadSlots(state.slots, state.strategy);
      return;
    }
    if (isHashSlotList(state)) {
      this.loadSlots(state);
      return;
    }
    super.restoreState(state);
  }

  public generate(): void {
    this.loadKeys(generateCollidingKeys(), this.strategy);
  }

  /** Every operation runs the page's C, so none can run in a browser that can't open it. */
  public validateOperation(): string {
    return refusalToOpen(() => openHashTable(this.strategy));
  }

  public insert(value: number): HashTableAnimationProducer {
    return this.run('insert', value);
  }

  public search(value: number): HashTableAnimationProducer {
    return this.run('search', value);
  }

  public delete(value: number): HashTableAnimationProducer {
    return this.run('delete', value);
  }

  /** Runs `operation` in the C, and plays it on the table, which only changes if that works. */
  private run(operation: HashOperation, key: number): HashTableAnimationProducer {
    assertKey(key);
    const table = openHashTable(this.strategy);
    const before = this.slots;
    const steps = table.run(operation, before, key);
    const producer = new HashTableAnimationProducer(drawHashTable(before, homeOf(steps)), before);
    producer.renderCode(table.code(operation));
    producer.playSteps(steps);
    this._slots = copySlots(slotsAfter(steps, before));
    return producer;
  }
}
