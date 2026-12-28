import { openHashTable } from '@/visualiser-src/hash-table-visualiser/c/hashTableProgram';
import type {
  HashSlot,
  HashStep,
  HashTableStep,
  ProbingStrategy,
} from '@/visualiser-src/hash-table-visualiser/c/hashTableStep';

export const CAPACITY = 11;

export const STRATEGIES = ['linear', 'quadratic', 'double'] as const satisfies ProbingStrategy[];

/** The C file each strategy runs, in c/. */
export const C_FILE: Record<ProbingStrategy, string> = {
  linear: 'linear_probing.c',
  quadratic: 'quadratic_probing.c',
  double: 'double_hashing.c',
};

/** One operation of the page, as tests write it. */
export type HashOp = { kind: 'insert' | 'search' | 'delete'; key: number };

export const ins = (key: number): HashOp => ({ kind: 'insert', key });
export const find = (key: number): HashOp => ({ kind: 'search', key });
export const del = (key: number): HashOp => ({ kind: 'delete', key });

export const E: HashSlot = { kind: 'empty' };
export const T: HashSlot = { kind: 'tombstone' };
export const K = (key: number): HashSlot => ({ kind: 'occupied', key });

/** An 11-slot table, empty except for `filled` (index → slot). */
export const table = (filled: Record<number, HashSlot> = {}): HashSlot[] =>
  Array.from({ length: CAPACITY }, (_, i) => filled[i] ?? E);

/** Short text for a table: `[-, DEL, 14, ...]`. */
export const pictureOf = (slots: readonly HashSlot[]) =>
  `[${slots.map((s) => (s.kind === 'empty' ? '-' : s.kind === 'tombstone' ? 'DEL' : s.key)).join(', ')}]`;

/** The operation as failures show it: `insert(25) on [-, -, -, 3, ...]`, after its strategy unless that's linear. */
export const callText = (
  { kind, key }: HashOp,
  start: readonly HashSlot[],
  strategy: ProbingStrategy = 'linear'
) => `${strategy === 'linear' ? '' : `${strategy} `}${kind}(${key}) on ${pictureOf(start)}`;

/** The steps the strategy's C gives for `op` on `start`. */
export const runOp = (
  { kind, key }: HashOp,
  start: readonly HashSlot[],
  strategy: ProbingStrategy = 'linear'
) => openHashTable(strategy).run(kind, start, key);

/** What a step does and its line, before the table after it is added. */
export type LinedStep = { line: number } & HashStep;

/** Each step with the table after it. Only an operation's last step changes the table, from `start` to `end`. */
export const withSlots = (
  steps: readonly LinedStep[],
  start: readonly HashSlot[],
  end: readonly HashSlot[]
): HashTableStep[] =>
  steps.map((step, i) => ({ ...step, slots: i === steps.length - 1 ? end : start }));

/** One step a line, for messages: `line 6: probe index 3 slot 14 probeNumber 1 firstTombstone null | [-, ...]`. */
export const describeHashSteps = (steps: readonly HashTableStep[]) =>
  steps.length === 0
    ? '  (no steps)'
    : steps
        .map(({ line, slots, kind, ...fields }) => {
          const parts = Object.entries(fields).map(
            ([name, value]) =>
              `${name} ${typeof value === 'object' && value !== null ? pictureOf([value]) : value}`
          );
          return `  line ${line}: ${[kind, ...parts].join(' ')} | ${pictureOf(slots)}`;
        })
        .join('\n');
