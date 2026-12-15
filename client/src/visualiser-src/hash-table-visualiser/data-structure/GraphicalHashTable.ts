import { runHashChainingStepLog, runHashTableStepLog } from '@/Services/crumbs/crumbs';
import type { HashOp, HashSlot, ProbingStrategy } from '@/Services/crumbs/crumbs';
import GraphicalDataStructure from '@/visualiser-src/common/GraphicalDataStructure';
import { injectIds } from '@/visualiser-src/common/helpers';
import { Documentation } from '@/visualiser-src/common/typedefs';
import SortsAnimationProducer from '@/visualiser-src/sorting-visualiser/animation-producer/SortsAnimationProducer';
import ChainingAnimationProducer from '../animation-producer/ChainingAnimationProducer';
import HashTableAnimationProducer from '../animation-producer/HashTableAnimationProducer';
import { ChainedTableState, copyChains, isChainedTableState } from '../util/chainedState';
import { generateCollidingKeys } from '../util/generateKeys';
import { isHashSlotList, isProbingTableState, type ProbingTableState } from '../util/probingState';
import { HASH_TABLE_CAPACITY } from '../util/shareEncoding';
import { drawChainedTable } from './ChainedTableCanvas';
import { drawHashTable } from './HashTableCanvas';

const emptySlots = (): HashSlot[] =>
  Array.from({ length: HASH_TABLE_CAPACITY }, () => ({ kind: 'empty' }));

const copySlots = (slots: readonly HashSlot[]): HashSlot[] => slots.map((slot) => ({ ...slot }));

type TableState = { strategy: ProbingStrategy; slots: HashSlot[] } | ChainedTableState;

type HashStrategy = TableState['strategy'];

const emptyTable = (strategy: HashStrategy): TableState =>
  strategy === 'chaining'
    ? { strategy, chains: Array.from({ length: HASH_TABLE_CAPACITY }, () => []) }
    : { strategy, slots: emptySlots() };

const withKeyInserted = (table: TableState, key: number): TableState => {
  const op: HashOp = { kind: 'insert', key };
  if (table.strategy === 'chaining') {
    const { chains } = runHashChainingStepLog({
      capacity: HASH_TABLE_CAPACITY,
      chains: copyChains(table.chains),
      op,
    });
    return { strategy: 'chaining', chains };
  }
  const { slots } = runHashTableStepLog(
    { capacity: HASH_TABLE_CAPACITY, slots: copySlots(table.slots), op },
    table.strategy
  );
  return { strategy: table.strategy, slots };
};

/** A linear table snapshots as its bare buckets, as v1 did; the others name their strategy. */
const snapshotOf = (table: TableState): HashSlot[] | ProbingTableState | ChainedTableState => {
  switch (table.strategy) {
    case 'chaining':
      return { strategy: 'chaining', chains: copyChains(table.chains) };
    case 'linear':
      return copySlots(table.slots);
    case 'quadratic':
    case 'double':
      return { strategy: table.strategy, slots: copySlots(table.slots) };
    default:
      return table satisfies never;
  }
};

const maxChainLengthOf = (...chainTables: number[][][]): number =>
  Math.max(0, ...chainTables.flatMap((chains) => chains.map((chain) => chain.length)));

/** A hash table of 11 buckets, by open addressing or separate chaining, whose operations run in crumbs.wasm. */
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
    switchToLinear: {
      args: [],
      description: 'Switch to linear probing',
      menu: 'hidden',
      noTimeline: true,
    },
    switchToQuadratic: {
      args: [],
      description: 'Switch to quadratic probing',
      menu: 'hidden',
      noTimeline: true,
    },
    switchToDouble: {
      args: [],
      description: 'Switch to double hashing',
      menu: 'hidden',
      noTimeline: true,
    },
    switchToChaining: {
      args: [],
      description: 'Switch to separate chaining',
      menu: 'hidden',
      noTimeline: true,
    },
  });

  private table: TableState = { strategy: 'linear', slots: emptySlots() };

  public constructor() {
    super();
    this.draw();
  }

  public get documentation(): Documentation {
    return GraphicalHashTable.documentation;
  }

  /** The open-addressing buckets; every bucket is empty while the table is chained. */
  public get slots(): HashSlot[] {
    return this.table.strategy === 'chaining' ? emptySlots() : copySlots(this.table.slots);
  }

  public get data(): number[] {
    if (this.table.strategy === 'chaining') return this.table.chains.flat();
    return this.table.slots.flatMap((slot) => (slot.kind === 'occupied' ? [slot.key] : []));
  }

  /** Inserts `values` in order into an empty linear-probing table and draws the result. */
  public load(values: number[]): void {
    this.loadKeys('linear', values);
  }

  /** Inserts `keys` in order into an empty table of `strategy` and draws the result. */
  private loadKeys(strategy: HashStrategy, keys: readonly number[]): void {
    this.table = keys.reduce(withKeyInserted, emptyTable(strategy));
    this.draw();
  }

  /** Draws exactly `slots`, keeping tombstones, as a table probed by `strategy`. */
  public loadSlots(slots: readonly HashSlot[], strategy: ProbingStrategy = 'linear'): void {
    if (slots.length !== HASH_TABLE_CAPACITY) {
      throw new Error(`A hash table has ${HASH_TABLE_CAPACITY} slots, got ${slots.length}.`);
    }
    this.table = { strategy, slots: copySlots(slots) };
    this.draw();
  }

  /** Draws exactly `chains`, one per bucket, each from its first node, as a chained table. */
  public loadChains(chains: readonly (readonly number[])[]): void {
    if (chains.length !== HASH_TABLE_CAPACITY) {
      throw new Error(`A hash table has ${HASH_TABLE_CAPACITY} chains, got ${chains.length}.`);
    }
    this.table = { strategy: 'chaining', chains: copyChains(chains) };
    this.draw();
  }

  public snapshotState(): HashSlot[] | ProbingTableState | ChainedTableState {
    return snapshotOf(this.table);
  }

  /** An empty table of the current strategy, so Clear and New keep the strategy. */
  public emptyVariantState(): HashSlot[] | ProbingTableState | ChainedTableState {
    return snapshotOf(emptyTable(this.table.strategy));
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
    this.loadKeys(this.table.strategy, generateCollidingKeys());
  }

  public insert(value: number): HashTableAnimationProducer | ChainingAnimationProducer {
    return this.run({ kind: 'insert', key: value });
  }

  public search(value: number): HashTableAnimationProducer | ChainingAnimationProducer {
    return this.run({ kind: 'search', key: value });
  }

  public delete(value: number): HashTableAnimationProducer | ChainingAnimationProducer {
    return this.run({ kind: 'delete', key: value });
  }

  public switchToLinear(): SortsAnimationProducer {
    return this.switchTo('linear');
  }

  public switchToQuadratic(): SortsAnimationProducer {
    return this.switchTo('quadratic');
  }

  public switchToDouble(): SortsAnimationProducer {
    return this.switchTo('double');
  }

  public switchToChaining(): SortsAnimationProducer {
    return this.switchTo('chaining');
  }

  /**
   * Redraws an empty table as an empty table of `strategy`, with no steps. A table holding keys
   * stays exactly as it is: re-inserting them under `strategy` is step 3c's.
   */
  private switchTo(strategy: HashStrategy): SortsAnimationProducer {
    if (this.data.length === 0) {
      this.table = emptyTable(strategy);
      this.draw();
    }
    return new SortsAnimationProducer();
  }

  private draw(): void {
    if (this.table.strategy === 'chaining') drawChainedTable(this.table.chains);
    else drawHashTable(this.table.slots);
  }

  private run(op: HashOp): HashTableAnimationProducer | ChainingAnimationProducer {
    return this.table.strategy === 'chaining'
      ? this.runChaining(op, this.table.chains)
      : this.runProbing(op, this.table.strategy, copySlots(this.table.slots));
  }

  private runChaining(op: HashOp, beforeChains: number[][]): ChainingAnimationProducer {
    const result = runHashChainingStepLog({
      capacity: HASH_TABLE_CAPACITY,
      chains: copyChains(beforeChains),
      op,
    });
    this.table = { strategy: 'chaining', chains: copyChains(result.chains) };
    const producer = new ChainingAnimationProducer(
      drawChainedTable(beforeChains),
      op,
      maxChainLengthOf(beforeChains, result.chains)
    );
    producer.playSteps(result.steps);
    return producer;
  }

  private runProbing(
    op: HashOp,
    strategy: ProbingStrategy,
    beforeSlots: HashSlot[]
  ): HashTableAnimationProducer {
    const result = runHashTableStepLog(
      { capacity: HASH_TABLE_CAPACITY, slots: beforeSlots, op },
      strategy
    );
    this.table = { strategy, slots: copySlots(result.slots) };
    const home = ((op.key % HASH_TABLE_CAPACITY) + HASH_TABLE_CAPACITY) % HASH_TABLE_CAPACITY;
    const producer = new HashTableAnimationProducer(
      drawHashTable(beforeSlots, home),
      op,
      beforeSlots,
      strategy
    );
    producer.playSteps(result.steps);
    return producer;
  }
}
