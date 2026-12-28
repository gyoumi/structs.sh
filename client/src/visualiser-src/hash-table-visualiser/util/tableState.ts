import { type ChainedTableStep, openChainedTable } from '../c/chainingProgram';
import { type HashTableStep, openHashTable } from '../c/hashTableProgram';
import type { HashSlot, ProbingStrategy } from '../c/hashTableStep';
import { type ChainedTableState, copyChains, emptyChains } from './chainedState';
import type { ProbingTableState } from './probingState';
import { HASH_TABLE_CAPACITY } from './shareEncoding';

export const emptySlots = (): HashSlot[] =>
  Array.from({ length: HASH_TABLE_CAPACITY }, () => ({ kind: 'empty' }));

export const copySlots = (slots: readonly HashSlot[]): HashSlot[] =>
  slots.map((slot) => ({ ...slot }));

type ProbedTable = { strategy: ProbingStrategy; slots: HashSlot[] };

/** The drawn table: a probed one's buckets, or a chained one's chains. */
export type TableState = ProbedTable | ChainedTableState;

export type HashStrategy = TableState['strategy'];

/** What is saved of a table: a linear one is its bare slots, and the others name their strategy. */
export type SavedState = HashSlot[] | ProbingTableState | ChainedTableState;

export const savedStateOf = (table: TableState): SavedState => {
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

export const emptyTable = (strategy: HashStrategy): TableState =>
  strategy === 'chaining' ? { strategy, chains: emptyChains() } : { strategy, slots: emptySlots() };

/** Opens the C that `strategy`'s operations run. Throws if the browser can't. */
export const openTable = (strategy: HashStrategy): unknown =>
  strategy === 'chaining' ? openChainedTable() : openHashTable(strategy);

/** The buckets once `steps` have run on `slots`. */
export const slotsAfter = (
  steps: readonly HashTableStep[],
  slots: readonly HashSlot[]
): HashSlot[] => copySlots(steps.at(-1)?.slots ?? slots);

/** The chains once `steps` have run on `chains`. */
export const chainsAfter = (
  steps: readonly ChainedTableStep[],
  chains: readonly (readonly number[])[]
): number[][] => copyChains(steps.at(-1)?.chains ?? chains);

/** `table` once the C has inserted `key`. */
export const withKeyInserted = (table: TableState, key: number): TableState => {
  if (table.strategy === 'chaining') {
    const { strategy, chains } = table;
    return { strategy, chains: chainsAfter(openChainedTable().run('insert', chains, key), chains) };
  }
  const { strategy, slots } = table;
  return { strategy, slots: slotsAfter(openHashTable(strategy).run('insert', slots, key), slots) };
};

/** The bucket the key hashes to, which the pointer starts under. */
export const homeOf = ([first]: readonly HashTableStep[]): number =>
  first?.kind === 'computeHash' ? first.index : 0;

export const longestChain = (chains: readonly (readonly number[])[]): number =>
  Math.max(...chains.map((chain) => chain.length));

/** A key put into a table that's being rebuilt, and the steps the C took. */
type KeyInsert<Step> = { key: number; steps: Step[] };

export type ProbedRebuild = {
  status: 'probing';
  table: ProbedTable;
  inserts: KeyInsert<HashTableStep>[];
};

export type ChainedRebuild = {
  status: 'chaining';
  table: ChainedTableState;
  inserts: KeyInsert<ChainedTableStep>[];
};

/** Every key inserted under a new strategy, or the first key that doesn't fit. */
export type Rebuild = { status: 'refused'; key: number } | ProbedRebuild | ChainedRebuild;

const probedRebuild = (strategy: ProbingStrategy, keys: readonly number[]): Rebuild => {
  const program = openHashTable(strategy);
  const inserts: KeyInsert<HashTableStep>[] = [];
  let slots = emptySlots();
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const steps = program.run('insert', slots, key);
    if (steps.at(-1)?.kind === 'tableFull') return { status: 'refused', key };
    inserts.push({ key, steps });
    slots = slotsAfter(steps, slots);
  }
  return { status: 'probing', table: { strategy, slots }, inserts };
};

const chainedRebuild = (keys: readonly number[]): Rebuild => {
  const program = openChainedTable();
  let chains = emptyChains();
  const inserts = keys.map((key) => {
    const steps = program.run('insert', chains, key);
    chains = chainsAfter(steps, chains);
    return { key, steps };
  });
  return { status: 'chaining', table: { strategy: 'chaining', chains }, inserts };
};

/** Runs the C's insert for each of `keys` in turn, starting from an empty table of `strategy`. */
export const rebuildUnder = (strategy: HashStrategy, keys: readonly number[]): Rebuild =>
  strategy === 'chaining' ? chainedRebuild(keys) : probedRebuild(strategy, keys);
