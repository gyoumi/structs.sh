import type { ArrayStep } from '../../../Services/compiler/arraySteps';
import { type PageProgram, pageProgram } from '../../common/pageProgram';
import sortingWasm from './sorting.c?session';
import { type SortingOperation, sortSteps } from './sortSteps';

export type { SortingOperation };

/** Its `run` runs a sorting operation on the array whose values are given. */
export type SortingProgram = PageProgram<SortingOperation, ArrayStep>;

/** Opens sorting.c the first time it's called. Throws if the browser can't, and the next call tries again. */
export const openSorting: () => SortingProgram = pageProgram({
  file: 'sorting.c',
  wasm: sortingWasm,
  build: (values) => values.map((value) => ['append', value]),
  stepsFor({ array }) {
    if (array === null) throw new Error('sorting.c has no array annotation.');
    return (run, operation) => sortSteps(run, operation);
  },
});
