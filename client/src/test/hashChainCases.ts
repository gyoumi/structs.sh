import type { ChainStep, HashOp } from '@/Services/challenges/challenges';
import GraphicalHashTable from '@/visualiser-src/hash-table-visualiser/data-structure/GraphicalHashTable';
import { chained, chains, wasmChainRun, type Chains } from './hashChains';

/**
 * The separate chaining operations the step player tests run (docs/hash-table-v2.md, step 1c,
 * "Each step"). Every ChainStep is one timestamped step except unlink, which is two, and an
 * operation ending at found, alreadyPresent, append or notFound gets one more, the settle step, on
 * the same line as the step before it.
 *
 * The table every case starts from: bucket 0 holds 0 → 11 → 22, bucket 1 holds 12 → 23 → 34,
 * bucket 2 holds 13 → 24, bucket 5 holds 16 and bucket 6 holds 17, so bucket 1's markers and
 * delete arc have full rows above and below them.
 */

export const START = chains({ 0: [0, 11, 22], 1: [12, 23, 34], 2: [13, 24], 5: [16], 6: [17] });

/** The C statement on each line a step highlights, from the plan's code. */
export const STATEMENTS: Record<HashOp['kind'], Record<number, string>> = {
  insert: {
    2: 'int i = key % ht->size;',
    6: 'if (curr->key == key) {',
    7: 'return;',
    14: 'ht->chains[i] = new;',
    16: 'last->next = new;',
  },
  search: {
    2: 'int i = key % ht->size;',
    5: 'if (curr->key == key) {',
    6: 'return true;',
    10: 'return false;',
  },
  delete: {
    2: 'int i = key % ht->size;',
    5: 'while (curr != NULL && curr->key != key) {',
    10: 'return;',
    13: 'ht->chains[i] = curr->next;',
    15: 'prev->next = curr->next;',
    17: 'free(curr);',
  },
};

export type ChainStepKind = ChainStep['kind'];

/** The ChainStep kinds an operation can end at that the settle step follows. */
export const SETTLING_STEP_KINDS: ReadonlySet<ChainStepKind> = new Set([
  'found',
  'alreadyPresent',
  'append',
  'notFound',
]);

export type ChainCase = {
  label: string;
  op: HashOp;
  /** The ChainStep kinds the wasm should log (a fixture check). */
  kinds: ChainStepKind[];
  /**
   * The line each stop highlights: one per step, two for unlink, and the settle step after
   * found, alreadyPresent, append or notFound, on the line of the step before it.
   */
  lines: number[];
  /** The chains after the operation. */
  expectedChains: Chains;
};

const ins = (key: number): HashOp => ({ kind: 'insert', key });
const find = (key: number): HashOp => ({ kind: 'search', key });
const del = (key: number): HashOp => ({ kind: 'delete', key });
export const withBucket = (bucket: number, keys: number[]) =>
  START.map((chain, b) => (b === bucket ? keys : [...chain]));

const V = 'visit' as const;

export const CASES: ChainCase[] = [
  {
    label: 'insert 7 into the empty bucket 7',
    op: ins(7),
    kinds: ['computeHash', 'append'],
    lines: [2, 14, 14],
    expectedChains: withBucket(7, [7]),
  },
  {
    label: 'insert 27 appends to bucket 5’s one node',
    op: ins(27),
    kinds: ['computeHash', V, 'append'],
    lines: [2, 6, 16, 16],
    expectedChains: withBucket(5, [16, 27]),
  },
  {
    label: 'insert 45 appends to bucket 1’s three nodes',
    op: ins(45),
    kinds: ['computeHash', V, V, V, 'append'],
    lines: [2, 6, 6, 6, 16, 16],
    expectedChains: withBucket(1, [12, 23, 34, 45]),
  },
  {
    label: 'insert 12, already bucket 1’s first node',
    op: ins(12),
    kinds: ['computeHash', V, 'alreadyPresent'],
    lines: [2, 6, 7, 7],
    expectedChains: START,
  },
  {
    label: 'insert 34, already bucket 1’s last node',
    op: ins(34),
    kinds: ['computeHash', V, V, V, 'alreadyPresent'],
    lines: [2, 6, 6, 6, 7, 7],
    expectedChains: START,
  },
  {
    label: 'search 12 found at bucket 1’s first node',
    op: find(12),
    kinds: ['computeHash', V, 'found'],
    lines: [2, 5, 6, 6],
    expectedChains: START,
  },
  {
    label: 'search 23 found at bucket 1’s middle node',
    op: find(23),
    kinds: ['computeHash', V, V, 'found'],
    lines: [2, 5, 5, 6, 6],
    expectedChains: START,
  },
  {
    label: 'search 34 found at bucket 1’s last node',
    op: find(34),
    kinds: ['computeHash', V, V, V, 'found'],
    lines: [2, 5, 5, 5, 6, 6],
    expectedChains: START,
  },
  {
    label: 'search 9 misses at the empty bucket 9',
    op: find(9),
    kinds: ['computeHash', 'notFound'],
    lines: [2, 10, 10],
    expectedChains: START,
  },
  {
    label: 'search 56 walks bucket 1 to its end and misses',
    op: find(56),
    kinds: ['computeHash', V, V, V, 'notFound'],
    lines: [2, 5, 5, 5, 10, 10],
    expectedChains: START,
  },
  {
    label: 'delete 17, bucket 6’s only node',
    op: del(17),
    kinds: ['computeHash', V, 'unlink'],
    lines: [2, 5, 13, 17],
    expectedChains: withBucket(6, []),
  },
  {
    label: 'delete 12, the first of bucket 1’s three',
    op: del(12),
    kinds: ['computeHash', V, 'unlink'],
    lines: [2, 5, 13, 17],
    expectedChains: withBucket(1, [23, 34]),
  },
  {
    label: 'delete 23, bucket 1’s middle node',
    op: del(23),
    kinds: ['computeHash', V, V, 'unlink'],
    lines: [2, 5, 5, 15, 17],
    expectedChains: withBucket(1, [12, 34]),
  },
  {
    label: 'delete 34, bucket 1’s last node',
    op: del(34),
    kinds: ['computeHash', V, V, V, 'unlink'],
    lines: [2, 5, 5, 5, 15, 17],
    expectedChains: withBucket(1, [12, 23]),
  },
  {
    label: 'delete 67 walks bucket 1 to its end and misses',
    op: del(67),
    kinds: ['computeHash', V, V, V, 'notFound'],
    lines: [2, 5, 5, 5, 10, 10],
    expectedChains: START,
  },
  {
    label: 'delete 10 misses at the empty bucket 10',
    op: del(10),
    kinds: ['computeHash', 'notFound'],
    lines: [2, 10, 10],
    expectedChains: START,
  },
];

/** The ChainStep kind a case ends at. */
export const lastKind = (c: ChainCase): ChainStepKind => c.kinds[c.kinds.length - 1];

/** The cases that end with a settle step. */
export const SETTLING_CASES = CASES.filter((c) => SETTLING_STEP_KINDS.has(lastKind(c)));

export const bucketOf = (key: number) => key % 11;

type ChainStopBody =
  | { kind: Exclude<ChainStepKind, 'unlink'>; position: number | null }
  | { kind: 'unlink'; position: number | null; unlinkPhase: 'relink' | 'free' }
  | { kind: 'settle'; position: null; settledKind: ChainStepKind };

type ChainStopWithoutLine = ChainStopBody & { label: string };

export type ChainStop = ChainStopWithoutLine & { line: number };

/**
 * The stops a case should make, in order: one per wasm step, two for unlink, and the settle step
 * after found, alreadyPresent, append or notFound.
 */
export const stopsOf = (c: ChainCase): ChainStop[] => {
  const { steps } = wasmChainRun(START, c.op);
  const stops = steps.flatMap((step): ChainStopWithoutLine[] => {
    const position = 'position' in step ? step.position : null;
    const at = position === null ? '' : ` at position ${position}`;
    if (step.kind === 'unlink')
      return [
        {
          label: `unlink${at} (relink)`,
          kind: step.kind,
          position,
          unlinkPhase: 'relink',
        },
        { label: `unlink${at} (free)`, kind: step.kind, position, unlinkPhase: 'free' },
      ];
    return [{ label: `${step.kind}${at}`, kind: step.kind, position }];
  });
  const last = steps[steps.length - 1]?.kind;
  if (last && SETTLING_STEP_KINDS.has(last))
    stops.push({
      label: `settle (after ${last})`,
      kind: 'settle',
      position: null,
      settledKind: last,
    });
  return stops.map((stop, i): ChainStop => ({ ...stop, line: c.lines[i] }));
};

export const describeOp = ({ kind, key }: HashOp) => `${kind}(${key})`;

export const runCase = (c: ChainCase) => {
  const hashTable = new GraphicalHashTable();
  hashTable.restoreState(chained(START));
  const producer = hashTable[c.op.kind](c.op.key);
  return { hashTable, producer };
};
