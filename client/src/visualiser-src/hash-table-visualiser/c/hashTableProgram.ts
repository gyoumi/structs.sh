import { type PageProgram, pageProgram } from '../../common/pageProgram';
import { HASH_TABLE_CAPACITY } from '../util/shareEncoding';
import doubleHashingWasm from './double_hashing.c?session';
import { type HashOperation, hashSteps, stateOf } from './hashSteps';
import type { HashSlot, HashTableStep, ProbingStrategy } from './hashTableStep';
import linearProbingWasm from './linear_probing.c?session';
import quadraticProbingWasm from './quadratic_probing.c?session';

export type { HashOperation, HashTableStep };

/** Its `run` runs a hash table operation on the table with the given slots, wherever its keys are. */
export type HashTableProgram = PageProgram<HashOperation, HashTableStep, readonly HashSlot[]>;

const openerOf = (
  file: string,
  wasm: Uint8Array<ArrayBuffer>,
  strategy: ProbingStrategy
): (() => HashTableProgram) =>
  pageProgram({
    file,
    wasm,
    build(slots: readonly HashSlot[]) {
      if (slots.length !== HASH_TABLE_CAPACITY) {
        throw new RangeError(`A hash table has ${HASH_TABLE_CAPACITY} slots, got ${slots.length}`);
      }
      return slots.map((slot, index) => [
        'set',
        index,
        slot.kind === 'occupied' ? slot.key : 0,
        stateOf(slot),
      ]);
    },
    stepsFor({ array }) {
      if (!array?.state) throw new Error(`${file} has no array annotation with a state.`);
      return (run, operation) => hashSteps(run, operation, strategy);
    },
  });

const OPENERS: Record<ProbingStrategy, () => HashTableProgram> = {
  linear: openerOf('linear_probing.c', linearProbingWasm, 'linear'),
  quadratic: openerOf('quadratic_probing.c', quadraticProbingWasm, 'quadratic'),
  double: openerOf('double_hashing.c', doubleHashingWasm, 'double'),
};

/** Opens the C of a table probed by `strategy` the first time it's asked for. Throws if the browser can't, and the next call tries again. */
export const openHashTable = (strategy: ProbingStrategy = 'linear'): HashTableProgram =>
  OPENERS[strategy]();
