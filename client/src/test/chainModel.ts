import { CAPACITY, type HashOp } from './hashTables';
import type { Chains, LinedChainStep } from './chainedTables';

// What each operation should do to a table of chains, worked out from the table of steps in section 28 of
// docs/structs-compiler.md (11b), and not from the C the page runs. c/chainSteps.rustRecordings.test.ts checks these
// answers against what v2's page showed when it played its Rust table, so other tests can use them on any table.

/** What an operation did, in order, with the line marked at each step, and the table it left. */
export type ChainAnswer = { steps: LinedChainStep[]; chains: Chains };

const VISIT_LINE = { insert: 6, search: 5, delete: 5 } as const;

const lastSteps = ({ kind, key }: HashOp, bucket: number, at: number, length: number) => {
  const found = at >= 0;
  const node = { key, bucket, position: found ? at : length };
  switch (kind) {
    case 'insert':
      return found
        ? [{ line: 7, kind: 'alreadyPresent' as const, ...node }]
        : [{ line: length === 0 ? 14 : 16, kind: 'append' as const, ...node }];
    case 'search':
      return found
        ? [{ line: 6, kind: 'found' as const, ...node }]
        : [{ line: 10, kind: 'notFound' as const, key, bucket }];
    case 'delete':
      return found
        ? [
            { line: at === 0 ? 13 : 15, kind: 'unlink' as const, ...node },
            { line: 17, kind: 'free' as const, ...node },
          ]
        : [{ line: 10, kind: 'notFound' as const, key, bucket }];
    default:
      return kind satisfies never;
  }
};

/** The right answer for `op` on a table holding `start`, wherever its keys are. */
export const chainAnswer = (start: Chains, op: HashOp): ChainAnswer => {
  const { kind, key } = op;
  const bucket = key % CAPACITY;
  const chain = start[bucket];
  const at = chain.indexOf(key);
  const walked = at < 0 ? chain : chain.slice(0, at + 1);
  const steps: LinedChainStep[] = [
    { line: 2, kind: 'computeHash', key, capacity: CAPACITY, index: bucket },
    ...walked.map(
      (held, position): LinedChainStep => ({
        line: VISIT_LINE[kind],
        kind: 'visit',
        bucket,
        position,
        key: held,
      })
    ),
    ...lastSteps(op, bucket, at, chain.length),
  ];
  const after = () => {
    if (kind === 'insert' && at < 0) return [...chain, key];
    if (kind === 'delete' && at >= 0) return chain.filter((_, position) => position !== at);
    return chain;
  };
  return { steps, chains: start.map((keys, b) => (b === bucket ? after() : [...keys])) };
};

/** The table that inserting `keys` in order into an empty one gives. */
export const chainsFrom = (keys: readonly number[]): Chains =>
  keys.reduce<Chains>(
    (chains, key) => chainAnswer(chains, { kind: 'insert', key }).chains,
    Array.from({ length: CAPACITY }, () => [])
  );
