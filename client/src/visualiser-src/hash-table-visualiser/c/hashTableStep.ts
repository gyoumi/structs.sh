/** How a key that finds its bucket full goes on to the next one. */
export type ProbingStrategy = 'linear' | 'quadratic' | 'double';

/** One bucket of the hash table. */
export type HashSlot =
  | { kind: 'empty' }
  | { kind: 'occupied'; key: number }
  | { kind: 'tombstone' };

/** What one step of an operation does. */
export type HashStep =
  | { kind: 'computeHash'; key: number; capacity: number; index: number }
  | { kind: 'computeSecondHash'; key: number; step: number }
  | {
      kind: 'probe';
      index: number;
      slot: HashSlot;
      probeNumber: number;
      firstTombstone: number | null;
    }
  | { kind: 'place'; key: number; index: number; replacedTombstone: boolean }
  | { kind: 'alreadyPresent'; key: number; index: number }
  | { kind: 'found'; key: number; index: number }
  | { kind: 'notFound'; key: number }
  | { kind: 'markTombstone'; key: number; index: number }
  | { kind: 'tableFull'; key: number };

export type HashTableStep = {
  /** The line of the operation's `code` to highlight, from 1. */
  line: number;
  /** The table once the step is done. */
  slots: readonly HashSlot[];
} & HashStep;
