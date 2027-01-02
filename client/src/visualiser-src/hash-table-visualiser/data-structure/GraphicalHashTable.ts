import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import GraphicalDataStructure from '@/visualiser-src/common/GraphicalDataStructure';
import { injectIds } from '@/visualiser-src/common/helpers';
import { refusalToOpen } from '@/visualiser-src/common/pageProgram';
import { Documentation } from '@/visualiser-src/common/typedefs';
import SortsAnimationProducer from '@/visualiser-src/sorting-visualiser/animation-producer/SortsAnimationProducer';
import ChainingAnimationProducer from '../animation-producer/ChainingAnimationProducer';
import HashTableAnimationProducer from '../animation-producer/HashTableAnimationProducer';
import { playRebuild } from '../animation-producer/playRebuild';
import { openChainedTable } from '../c/chainingProgram';
import { openHashTable } from '../c/hashTableProgram';
import type { HashSlot, ProbingStrategy } from '../c/hashTableStep';
import { copyChains, isChainedTableState } from '../util/chainedState';
import { generateCollidingKeys } from '../util/generateKeys';
import { isHashSlotList, isProbingTableState } from '../util/probingState';
import { HASH_TABLE_CAPACITY, isHashKey } from '../util/shareEncoding';
import {
  chainsAfter,
  copySlots,
  emptySlots,
  emptyTable,
  type HashStrategy,
  homeOf,
  longestChain,
  openTable,
  rebuildUnder,
  type SavedState,
  savedStateOf,
  slotsAfter,
  type TableState,
  withKeyInserted,
} from '../util/tableState';
import { drawChainedTable } from './ChainedTableCanvas';
import { drawHashTable } from './HashTableCanvas';

type KeyOperation = 'insert' | 'search' | 'delete';

type HashTableProducer = HashTableAnimationProducer | ChainingAnimationProducer;

/** The commands that change a table's strategy, and the strategy they leave it with. */
const SWITCHES: Partial<Record<string, HashStrategy>> = {
  switchToLinear: 'linear',
  switchToQuadratic: 'quadratic',
  switchToDouble: 'double',
  switchToChaining: 'chaining',
};

const STRATEGY_NAMES: Record<HashStrategy, string> = {
  linear: 'linear probing',
  quadratic: 'quadratic probing',
  double: 'double hashing',
  chaining: 'separate chaining',
};

const assertKey = (key: number): void => {
  if (!isHashKey(key)) {
    throw new RangeError(
      `A hash table key must be a whole number from 0 to 99, got ${String(key)}`
    );
  }
};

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
    switchToLinear: {
      args: [],
      description: 'Switch to linear probing',
      menu: 'hidden',
    },
    switchToQuadratic: {
      args: [],
      description: 'Switch to quadratic probing',
      menu: 'hidden',
    },
    switchToDouble: {
      args: [],
      description: 'Switch to double hashing',
      menu: 'hidden',
    },
    switchToChaining: {
      args: [],
      description: 'Switch to separate chaining',
      menu: 'hidden',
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

  /** Chains need a column of buckets, and probing a row. */
  public get layout(): 'row' | 'column' {
    return this.table.strategy === 'chaining' ? 'column' : 'row';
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
    if (Array.isArray(state) && state.every(isHashKey)) this.load(state);
  }

  public generate(): void {
    this.loadKeys(generateCollidingKeys(), this.table.strategy);
  }

  /**
   * Every operation runs the page's C, so none can run in a browser that can't open it. A switch is
   * also refused when a key doesn't fit under the new strategy.
   */
  public validateOperation(command: string): string {
    const next = SWITCHES[command];
    const cannotOpen = refusalToOpen(() => openTable(next ?? this.table.strategy));
    if (cannotOpen !== '' || next === undefined) return cannotOpen;
    const rebuild = rebuildUnder(next, this.data);
    if (rebuild.status !== 'refused') return '';
    const now = STRATEGY_NAMES[this.table.strategy];
    return `${rebuild.key} doesn't fit under ${STRATEGY_NAMES[next]}, so the table stays on ${now}.`;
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

  public switchToLinear(): AnimationProducer {
    return this.switchTo('linear');
  }

  public switchToQuadratic(): AnimationProducer {
    return this.switchTo('quadratic');
  }

  public switchToDouble(): AnimationProducer {
    return this.switchTo('double');
  }

  public switchToChaining(): AnimationProducer {
    return this.switchTo('chaining');
  }

  /**
   * Inserts the keys again in bucket order under `strategy`, as one run. An empty table is only drawn
   * again. Keys that don't all fit change nothing, though `validateOperation` refuses them first.
   */
  private switchTo(strategy: HashStrategy): AnimationProducer {
    const rebuild = rebuildUnder(strategy, this.data);
    if (rebuild.status === 'refused') return new SortsAnimationProducer();
    if (rebuild.inserts.length === 0) {
      this.show(rebuild.table);
      return new SortsAnimationProducer();
    }
    const producer = playRebuild(this.table, rebuild);
    this.table = rebuild.table;
    return producer;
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
