import GraphicalDataStructure from '@/visualiser-src/common/GraphicalDataStructure';
import { injectIds } from '@/visualiser-src/common/helpers';
import { refusalToOpen } from '@/visualiser-src/common/pageProgram';
import { Documentation } from '@/visualiser-src/common/typedefs';
import ChainingAnimationProducer from '../animation-producer/ChainingAnimationProducer';
import HashTableAnimationProducer from '../animation-producer/HashTableAnimationProducer';
import { type ChainedTableStep, openChainedTable } from '../c/chainingProgram';
import { type HashTableStep, openHashTable } from '../c/hashTableProgram';
import type { HashSlot, ProbingStrategy } from '../c/hashTableStep';
import {
  type ChainedTableState,
  copyChains,
  emptyChains,
  isChainedTableState,
} from '../util/chainedState';
import { generateCollidingKeys } from '../util/generateKeys';
import { isHashSlotList, isProbingTableState, type ProbingTableState } from '../util/probingState';
import { HASH_TABLE_CAPACITY, isHashKey } from '../util/shareEncoding';
import { drawChainedTable } from './ChainedTableCanvas';
import { drawHashTable } from './HashTableCanvas';

type KeyOperation = 'insert' | 'search' | 'delete';

type HashTableProducer = HashTableAnimationProducer | ChainingAnimationProducer;

const emptySlots = (): HashSlot[] =>
  Array.from({ length: HASH_TABLE_CAPACITY }, () => ({ kind: 'empty' }));

const copySlots = (slots: readonly HashSlot[]): HashSlot[] => slots.map((slot) => ({ ...slot }));

/** The drawn table: a probed one's buckets, or a chained one's chains. */
type TableState = { strategy: ProbingStrategy; slots: HashSlot[] } | ChainedTableState;

type HashStrategy = TableState['strategy'];

/** What is saved of a table: a linear one is its bare slots, and the others name their strategy. */
type SavedState = HashSlot[] | ProbingTableState | ChainedTableState;

const savedStateOf = (table: TableState): SavedState => {
  switch (table.strategy) {
    case 'linear':
      return copySlots(table.slots);
    case 'quadratic':
    case 'double':
      return { strategy: table.strategy, slots: copySlots(table.slots) };
    case 'chaining':
      return { strategy: 'chaining', chains: copyChains(table.chains) };
    default:
      return table satisfies never;
  }
};

const emptyTable = (strategy: HashStrategy): TableState =>
  strategy === 'chaining' ? { strategy, chains: emptyChains() } : { strategy, slots: emptySlots() };

/** Opens the C that `strategy`'s operations run. Throws if the browser can't. */
const openTable = (strategy: HashStrategy): unknown =>
  strategy === 'chaining' ? openChainedTable() : openHashTable(strategy);

const assertKey = (key: number): void => {
  if (!isHashKey(key)) {
    throw new RangeError(
      `A hash table key must be a whole number from 0 to 99, got ${String(key)}`
    );
  }
};

/** The buckets once `steps` have run on `slots`. */
const slotsAfter = (steps: readonly HashTableStep[], slots: readonly HashSlot[]): HashSlot[] =>
  copySlots(steps.at(-1)?.slots ?? slots);

/** The chains once `steps` have run on `chains`. */
const chainsAfter = (
  steps: readonly ChainedTableStep[],
  chains: readonly (readonly number[])[]
): number[][] => copyChains(steps.at(-1)?.chains ?? chains);

/** `table` once the C has inserted `key`. */
const withKeyInserted = (table: TableState, key: number): TableState => {
  if (table.strategy === 'chaining') {
    const { strategy, chains } = table;
    return { strategy, chains: chainsAfter(openChainedTable().run('insert', chains, key), chains) };
  }
  const { strategy, slots } = table;
  return { strategy, slots: slotsAfter(openHashTable(strategy).run('insert', slots, key), slots) };
};

const longestChain = (chains: readonly (readonly number[])[]): number =>
  Math.max(...chains.map((chain) => chain.length));

/** The bucket the key hashes to, which the pointer starts under. */
const homeOf = ([first]: readonly HashTableStep[]): number =>
  first?.kind === 'computeHash' ? first.index : 0;

/** A hash table of 11 buckets, running its strategy's C for every operation. */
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

  private table: TableState = emptyTable('linear');

  public constructor() {
    super();
    this.show(this.table);
  }

  public get documentation(): Documentation {
    return GraphicalHashTable.documentation;
  }

  /** A probed table's buckets. They are all empty while the table is chained. */
  public get slots(): HashSlot[] {
    return this.table.strategy === 'chaining' ? emptySlots() : copySlots(this.table.slots);
  }

  public get data(): number[] {
    if (this.table.strategy === 'chaining') return this.table.chains.flat();
    return this.table.slots.flatMap((slot) => (slot.kind === 'occupied' ? [slot.key] : []));
  }

  /** Inserts `values` in order into an empty linear-probing table and draws the result. */
  public load(values: number[]): void {
    this.loadKeys(values, 'linear');
  }

  /** The C does the inserting, so the table is left empty in a browser that can't open it. */
  private loadKeys(keys: number[], strategy: HashStrategy): void {
    keys.forEach(assertKey);
    const empty = emptyTable(strategy);
    const canOpen = refusalToOpen(() => openTable(strategy)) === '';
    this.show(canOpen ? keys.reduce(withKeyInserted, empty) : empty);
  }

  /** Draws exactly `slots`, keeping tombstones, as a table probed by `strategy`. */
  public loadSlots(slots: readonly HashSlot[], strategy: ProbingStrategy = 'linear'): void {
    if (slots.length !== HASH_TABLE_CAPACITY) {
      throw new Error(`A hash table has ${HASH_TABLE_CAPACITY} slots, got ${slots.length}.`);
    }
    this.show({ strategy, slots: copySlots(slots) });
  }

  /** Draws exactly `chains`, each bucket's keys from its first node, as a chained table. */
  public loadChains(chains: readonly (readonly number[])[]): void {
    if (chains.length !== HASH_TABLE_CAPACITY) {
      throw new Error(`A hash table has ${HASH_TABLE_CAPACITY} chains, got ${chains.length}.`);
    }
    this.show({ strategy: 'chaining', chains: copyChains(chains) });
  }

  /** Draws `table`, and only keeps it if that works. */
  private show(table: TableState): void {
    if (table.strategy === 'chaining') drawChainedTable(table.chains);
    else drawHashTable(table.slots);
    this.table = table;
  }

  public snapshotState(): SavedState {
    return savedStateOf(this.table);
  }

  /** An empty table of the same strategy, so Clear and New keep it. */
  public emptyVariantState(): SavedState {
    return savedStateOf(emptyTable(this.table.strategy));
  }

  public restoreState(state: unknown): void {
    if (isChainedTableState(state)) {
      this.loadChains(state.chains);
      return;
    }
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
    this.loadKeys(generateCollidingKeys(), this.table.strategy);
  }

  /** Every operation runs the page's C, so none can run in a browser that can't open it. */
  public validateOperation(): string {
    return refusalToOpen(() => openTable(this.table.strategy));
  }

  public insert(value: number): HashTableProducer {
    return this.run('insert', value);
  }

  public search(value: number): HashTableProducer {
    return this.run('search', value);
  }

  public delete(value: number): HashTableProducer {
    return this.run('delete', value);
  }

  /** Runs `operation` in the C, and plays it on the table, which only changes if that works. */
  private run(operation: KeyOperation, key: number): HashTableProducer {
    assertKey(key);
    return this.table.strategy === 'chaining'
      ? this.runChained(operation, key, this.table.chains)
      : this.runProbed(operation, key, this.table.strategy, this.table.slots);
  }

  private runProbed(
    operation: KeyOperation,
    key: number,
    strategy: ProbingStrategy,
    before: readonly HashSlot[]
  ): HashTableAnimationProducer {
    const program = openHashTable(strategy);
    const steps = program.run(operation, before, key);
    const producer = new HashTableAnimationProducer(drawHashTable(before, homeOf(steps)), before);
    producer.renderCode(program.code(operation));
    producer.playSteps(steps);
    this.table = { strategy, slots: slotsAfter(steps, before) };
    return producer;
  }

  private runChained(
    operation: KeyOperation,
    key: number,
    before: readonly (readonly number[])[]
  ): ChainingAnimationProducer {
    const program = openChainedTable();
    const steps = program.run(operation, before, key);
    const after = chainsAfter(steps, before);
    const producer = new ChainingAnimationProducer(
      drawChainedTable(before),
      { operation, key },
      Math.max(longestChain(before), longestChain(after))
    );
    producer.renderCode(program.code(operation));
    producer.playSteps(steps);
    this.table = { strategy: 'chaining', chains: after };
    return producer;
  }
}
