import type { HashSlot, ProbingStrategy } from '@/Services/challenges/challenges';
import { HASH_TABLE_CAPACITY } from './shareEncoding';

/** A quadratic-probing or double-hashing table: every bucket as it stands. */
export interface ProbingTableState {
  strategy: Exclude<ProbingStrategy, 'linear'>;
  slots: HashSlot[];
}

const SLOT_KINDS: readonly unknown[] = ['empty', 'tombstone', 'occupied'];
const STRATEGIES: readonly unknown[] = ['linear', 'quadratic', 'double'];

/** Whether `state` is all 11 buckets of an open-addressing table. */
export const isHashSlotList = (state: unknown): state is HashSlot[] =>
  Array.isArray(state) &&
  state.length === HASH_TABLE_CAPACITY &&
  state.every(
    (slot: unknown) =>
      typeof slot === 'object' && slot !== null && SLOT_KINDS.includes((slot as HashSlot).kind)
  );

/** Whether `state` is an open-addressing table that names its probing strategy. */
export const isProbingTableState = (
  state: unknown
): state is { strategy: ProbingStrategy; slots: HashSlot[] } => {
  if (typeof state !== 'object' || state === null) return false;
  const { strategy, slots } = state as { strategy?: unknown; slots?: unknown };
  return STRATEGIES.includes(strategy) && isHashSlotList(slots);
};
