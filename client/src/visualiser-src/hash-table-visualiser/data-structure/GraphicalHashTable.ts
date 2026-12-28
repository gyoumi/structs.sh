import GraphicalDataStructure from '@/visualiser-src/common/GraphicalDataStructure';
import { injectIds } from '@/visualiser-src/common/helpers';
import { refusalToOpen } from '@/visualiser-src/common/pageProgram';
import { Documentation } from '@/visualiser-src/common/typedefs';
import HashTableAnimationProducer from '../animation-producer/HashTableAnimationProducer';
import { type HashOperation, type HashTableStep, openHashTable } from '../c/hashTableProgram';
import type { HashSlot } from '../c/hashTableStep';
import { generateCollidingKeys } from '../util/generateKeys';
import { HASH_TABLE_CAPACITY, isHashKey } from '../util/shareEncoding';
import { drawHashTable } from './HashTableCanvas';

const SLOT_KINDS = ['empty', 'tombstone', 'occupied'];

const emptySlots = (): HashSlot[] =>
  Array.from({ length: HASH_TABLE_CAPACITY }, () => ({ kind: 'empty' }));

const copySlots = (slots: readonly HashSlot[]): HashSlot[] => slots.map((slot) => ({ ...slot }));

const isSlotList = (state: unknown): state is HashSlot[] =>
  Array.isArray(state) &&
  state.length > 0 &&
  state.every(
    (slot: unknown) =>
      typeof slot === 'object' &&
      slot !== null &&
      SLOT_KINDS.includes((slot as { kind?: unknown }).kind as string)
  );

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

/** A linear-probing hash table of 11 buckets, running linear_probing.c for every operation. */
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

  /**
   * Inserts `values` in order into an empty table and draws the result. The C does the inserting,
   * so the table is left empty in a browser that can't open it.
   */
  public load(values: number[]): void {
    values.forEach(assertKey);
    if (refusalToOpen(openHashTable) !== '') {
      this.loadSlots(emptySlots());
      return;
    }
    const table = openHashTable();
    this.loadSlots(
      values.reduce<readonly HashSlot[]>(
        (slots, key) => slotsAfter(table.run('insert', slots, key), slots),
        emptySlots()
      )
    );
  }

  /** Draws exactly `slots`, keeping tombstones. */
  public loadSlots(slots: readonly HashSlot[]): void {
    if (slots.length !== HASH_TABLE_CAPACITY) {
      throw new Error(`A hash table has ${HASH_TABLE_CAPACITY} slots, got ${slots.length}.`);
    }
    drawHashTable(slots);
    this._slots = copySlots(slots);
  }

  public snapshotState(): HashSlot[] {
    return this.slots;
  }

  public restoreState(state: unknown): void {
    if (isSlotList(state)) {
      this.loadSlots(state);
      return;
    }
    super.restoreState(state);
  }

  public generate(): void {
    this.load(generateCollidingKeys());
  }

  /** Every operation runs the page's C, so none can run in a browser that can't open it. */
  public validateOperation(): string {
    return refusalToOpen(openHashTable);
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
    const table = openHashTable();
    const before = this.slots;
    const steps = table.run(operation, before, key);
    const producer = new HashTableAnimationProducer(drawHashTable(before, homeOf(steps)), before);
    producer.renderCode(table.code(operation));
    producer.playSteps(steps);
    this._slots = copySlots(slotsAfter(steps, before));
    return producer;
  }
}
