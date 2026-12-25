import type { ListStep } from '../../../Services/compiler/listSteps';
import { type PageProgram, pageProgram } from '../../common/pageProgram';
import linkedListWasm from './linked_list.c?session';
import { linkedListSteps } from './linkedListSteps';

export type LinkedListOperation = 'prepend' | 'append' | 'insert' | 'search' | 'delete';

/** Its `run` runs an operation on a list that holds the values, in order. */
export type LinkedListProgram = PageProgram<LinkedListOperation, ListStep>;

/** Opens linked_list.c the first time it's called. Throws if the browser can't, and the next call tries again. */
export const openLinkedList: () => LinkedListProgram = pageProgram({
  file: 'linked_list.c',
  wasm: linkedListWasm,
  build: (values) => [...values].reverse().map((value) => ['prepend', value]),
  stepsFor({ list }) {
    if (list === null) throw new Error('linked_list.c has no list annotation.');
    return (run, operation) => linkedListSteps(run, operation, list);
  },
});
