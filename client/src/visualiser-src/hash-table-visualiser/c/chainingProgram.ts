import { type PageProgram, pageProgram } from '../../common/pageProgram';
import { HASH_TABLE_CAPACITY } from '../util/shareEncoding';
import type { ChainedTableStep } from './chainStep';
import { type ChainOperation, chainSteps } from './chainSteps';
import separateChainingWasm from './separate_chaining.c?session';

export type { ChainedTableStep, ChainOperation };

/** Its `run` runs an operation on the table with the given chains: each bucket's keys, first node first. */
export type ChainedTableProgram = PageProgram<
  ChainOperation,
  ChainedTableStep,
  readonly (readonly number[])[]
>;

/** Opens separate_chaining.c the first time it's called. Throws if the browser can't, and the next call tries again. */
export const openChainedTable: () => ChainedTableProgram = pageProgram({
  file: 'separate_chaining.c',
  wasm: separateChainingWasm,
  build(chains: readonly (readonly number[])[]) {
    if (chains.length !== HASH_TABLE_CAPACITY) {
      throw new RangeError(`A hash table has ${HASH_TABLE_CAPACITY} chains, got ${chains.length}`);
    }
    return chains.flatMap((chain, bucket) =>
      [...chain].reverse().map((key): [ChainOperation, number, number] => ['push', bucket, key])
    );
  },
  stepsFor({ list }) {
    if (list === null) throw new Error('separate_chaining.c has no list annotation.');
    return (run, operation) => chainSteps(run, operation, list);
  },
});
