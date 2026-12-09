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

export const snippetFor = (kind: OpKind, strategy: ProbingStrategy = 'linear'): string =>
  SNIPPETS[strategy][kind];

const HASH_LINE = 2;
const SECOND_HASH_LINE = 3;
const DOUBLE_HASH_LINE_OFFSET = 1;

const strategyLineOffset = (strategy: ProbingStrategy): number =>
  strategy === 'double' ? DOUBLE_HASH_LINE_OFFSET : 0;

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

const probingLine = (
  kind: OpKind,
  step: Exclude<HashStep, { kind: 'computeHash' | 'computeSecondHash' }>,
  lastProbed: HashSlot | null,
  hadTombstone: boolean
): number => {
  switch (step.kind) {
    case 'probe': {
      const isNewFirstTombstone = !hadTombstone && step.firstTombstone === step.index;
      return kind === 'insert'
        ? insertProbeLine(step.slot, isNewFirstTombstone)
        : scanProbeLine(step.slot);
    }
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
 * the line that stopped the loop. `hadTombstone` describes earlier probes
 * only: when true, revisiting that tombstone does not assign `target` again.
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
      return probingLine(kind, step, lastProbed, hadTombstone) + strategyLineOffset(strategy);
  }
};
