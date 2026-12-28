import type { HashSlot } from '@/Services/crumbs/crumbs';
import { type PageProgram, pageProgram } from '../../common/pageProgram';
import { HASH_TABLE_CAPACITY } from '../util/shareEncoding';
import { type HashOperation, hashSteps, stateOf } from './hashSteps';
import type { HashTableStep } from './hashTableStep';
import linearProbingWasm from './linear_probing.c?session';

export type { HashOperation, HashTableStep };

/** Its `run` runs a hash table operation on the table with the given slots, wherever its keys are. */
export type HashTableProgram = PageProgram<HashOperation, HashTableStep, readonly HashSlot[]>;

/** Opens the hash table's C the first time it's asked for. Throws if the browser can't, and the next call tries again. */
export const openHashTable: () => HashTableProgram = pageProgram({
  file: 'linear_probing.c',
  wasm: linearProbingWasm,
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
    if (!array?.state) throw new Error('linear_probing.c has no array annotation with a state.');
    return hashSteps;
  },
});
