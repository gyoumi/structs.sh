import type { HashSlot, HashStep } from '@/Services/crumbs/crumbs';

export type HashTableStep = {
  /** The line of the operation's `code` to highlight, from 1. */
  line: number;
  /** The table once the step is done. */
  slots: readonly HashSlot[];
} & HashStep;
