import type { TreeStep } from '../../../Services/compiler/treeSteps';
import { type PageProgram, pageProgram } from '../../common/pageProgram';
import bstWasm from './bst.c?session';
import { bstSteps } from './bstSteps';

export type BstOperation =
  | 'insert'
  | 'delete'
  | 'rotate_left'
  | 'rotate_right'
  | 'inorder_traversal'
  | 'preorder_traversal'
  | 'postorder_traversal';

/** Its `run` runs an operation on the tree that inserting the values in order builds. */
export type BstProgram = PageProgram<BstOperation, TreeStep>;

/** Opens bst.c the first time it's called. Throws if the browser can't, and the next call tries again. */
export const openBst: () => BstProgram = pageProgram({
  file: 'bst.c',
  wasm: bstWasm,
  build: (values) => values.map((value) => ['insert', value]),
  stepsFor({ tree }) {
    if (tree === null) throw new Error('bst.c has no tree annotation.');
    return (run, operation) => bstSteps(run, operation, tree);
  },
});
