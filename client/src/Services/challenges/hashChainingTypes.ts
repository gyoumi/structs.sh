import type { HashOp } from './hashTableTypes';

/** One recorded event while a chaining operation runs, as game-server/challenges/src/hash_chaining.rs serialises it. A node's `position` counts from 0 at the first node of `bucket`'s chain. */
export type ChainStep =
  | { kind: 'computeHash'; key: number; capacity: number; index: number }
  | { kind: 'visit'; bucket: number; position: number; key: number }
  | { kind: 'append'; key: number; bucket: number; position: number }
  | { kind: 'alreadyPresent'; key: number; bucket: number; position: number }
  | { kind: 'found'; key: number; bucket: number; position: number }
  | { kind: 'notFound'; key: number; bucket: number }
  | { kind: 'unlink'; key: number; bucket: number; position: number };

/** A table of `capacity` buckets, where `chains[b]` is bucket `b`'s chain from its first node to its last, and the operation to run on it. */
export type HashChainingRequest = { capacity: number; chains: number[][]; op: HashOp };

/** The chains and step log after one operation. */
export type ChainRunResult = { chains: number[][]; steps: ChainStep[]; visits: number };
