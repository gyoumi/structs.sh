import type { HashSlot, ProbingStrategy } from '../c/hashTableStep';
import { HASH_TABLE_CAPACITY } from './shareEncoding';

/** What is saved of a table that isn't probed linearly. A linear one is saved as its bare slots. */
export interface ProbingTableState {
  strategy: Exclude<ProbingStrategy, 'linear'>;
  slots: HashSlot[];
}

const SLOT_KINDS: readonly unknown[] = ['empty', 'tombstone', 'occupied'];
const STRATEGIES: readonly unknown[] = ['quadratic', 'double'];

/** Whether `state` is all 11 buckets of a hash table. */
export const isHashSlotList = (state: unknown): state is HashSlot[] =>
  Array.isArray(state) &&
  state.length === HASH_TABLE_CAPACITY &&
  state.every(
    (slot: unknown) =>
      typeof slot === 'object' && slot !== null && SLOT_KINDS.includes((slot as HashSlot).kind)
  );

export const isProbingTableState = (state: unknown): state is ProbingTableState => {
  if (typeof state !== 'object' || state === null) return false;
  const { strategy, slots } = state as { strategy?: unknown; slots?: unknown };
  return STRATEGIES.includes(strategy) && isHashSlotList(slots);
};
