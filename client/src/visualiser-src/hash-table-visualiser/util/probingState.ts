import type { HashSlot, ProbingStrategy } from '../c/hashTableStep';
import { HASH_TABLE_CAPACITY, isHashKey } from './shareEncoding';

/** What is saved of a table that isn't probed linearly. A linear one is saved as its bare slots. */
export interface ProbingTableState {
  strategy: Exclude<ProbingStrategy, 'linear'>;
  slots: HashSlot[];
}

const STRATEGIES: readonly unknown[] = ['quadratic', 'double'];

const isHashSlot = (slot: unknown): slot is HashSlot => {
  if (typeof slot !== 'object' || slot === null || !('kind' in slot)) return false;
  if (slot.kind === 'occupied') return 'key' in slot && isHashKey(slot.key);
  return slot.kind === 'empty' || slot.kind === 'tombstone';
};

/** Whether `state` is all 11 buckets of a hash table. */
export const isHashSlotList = (state: unknown): state is HashSlot[] =>
  Array.isArray(state) && state.length === HASH_TABLE_CAPACITY && state.every(isHashSlot);

export const isProbingTableState = (state: unknown): state is ProbingTableState => {
  if (typeof state !== 'object' || state === null) return false;
  const { strategy, slots } = state as { strategy?: unknown; slots?: unknown };
  return STRATEGIES.includes(strategy) && isHashSlotList(slots);
};
