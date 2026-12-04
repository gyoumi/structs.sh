import type { HashOp, HashSlot, HashStep, ProbingStrategy } from '@/Services/challenges/challenges';
import {
  deleteCodeSnippet,
  doubleDeleteCodeSnippet,
  doubleInsertCodeSnippet,
  doubleSearchCodeSnippet,
  insertCodeSnippet,
  quadraticDeleteCodeSnippet,
  quadraticInsertCodeSnippet,
  quadraticSearchCodeSnippet,
  searchCodeSnippet,
} from './codeSnippets';

type OpKind = HashOp['kind'];

const SNIPPETS: Record<ProbingStrategy, Record<OpKind, string>> = {
  linear: { insert: insertCodeSnippet, search: searchCodeSnippet, delete: deleteCodeSnippet },
  quadratic: {
    insert: quadraticInsertCodeSnippet,
    search: quadraticSearchCodeSnippet,
    delete: quadraticDeleteCodeSnippet,
  },
  double: {
    insert: doubleInsertCodeSnippet,
    search: doubleSearchCodeSnippet,
    delete: doubleDeleteCodeSnippet,
  },
};

/** The C function shown in the code panel for each operation under `strategy`. */
export const snippetFor = (kind: OpKind, strategy: ProbingStrategy = 'linear'): string =>
  SNIPPETS[strategy][kind];

const HASH_LINE = 2;
const SECOND_HASH_LINE = 3;

const insertProbeLine = (slot: HashSlot, isFirstTombstone: boolean): number => {
  switch (slot.kind) {
    case 'empty':
      return 12;
    case 'tombstone':
      return isFirstTombstone ? 10 : 9;
    case 'occupied':
      return 6;
    default:
      return slot satisfies never;
  }
};

const scanProbeLine = (slot: HashSlot): number => (slot.kind === 'empty' ? 5 : 8);

/** The line `step` runs in the linear and quadratic snippets, which share line numbers. */
const probingLine = (
  kind: OpKind,
  step: Exclude<HashStep, { kind: 'computeHash' | 'computeSecondHash' }>,
  lastProbed: HashSlot | null,
  hadTombstone: boolean
): number => {
  switch (step.kind) {
    case 'probe':
      return kind === 'insert'
        ? insertProbeLine(step.slot, !hadTombstone && step.firstTombstone === step.index)
        : scanProbeLine(step.slot);
    case 'alreadyPresent':
      return 7;
    case 'tableFull':
      return 18;
    case 'place':
      return 21;
    case 'found':
    case 'markTombstone':
      return 9;
    case 'notFound':
      if (lastProbed?.kind === 'empty') return 6;
      return kind === 'search' ? 12 : 13;
    default:
      return step satisfies never;
  }
};

/**
 * The 1-indexed line of `snippetFor(kind, strategy)` that `step` runs.
 * `lastProbed` is the slot the previous probe looked at, so a miss highlights
 * the line that stopped the loop. `hadTombstone` says an earlier probe already
 * set `target`, so revisiting that tombstone does not assign it again. Double
 * hashing's `int step` line pushes every line after the hash down by one.
 */
export const lineForStep = (
  kind: OpKind,
  step: HashStep,
  lastProbed: HashSlot | null,
  strategy: ProbingStrategy = 'linear',
  hadTombstone = false
): number => {
  switch (step.kind) {
    case 'computeHash':
      return HASH_LINE;
    case 'computeSecondHash':
      return SECOND_HASH_LINE;
    default:
      return probingLine(kind, step, lastProbed, hadTombstone) + (strategy === 'double' ? 1 : 0);
  }
};
