import type { TreeStep } from '../../../Services/compiler/treeSteps';
import { type PageProgram, pageProgram } from '../../common/pageProgram';
import avlWasm from './avl.c?session';
import { avlSteps } from './avlSteps';

export type AvlOperation =
  | 'insert'
  | 'delete'
  | 'inorder_traversal'
  | 'preorder_traversal'
  | 'postorder_traversal';

/** Its `run` runs an operation on the AVL tree whose values, in preorder, are given. */
export type AvlProgram = PageProgram<AvlOperation, TreeStep>;

/**
 * An AVL tree's values from its preorder, a level at a time. Inserted in this
 * order they build the same tree without rotating, which preorder may not.
 */
export const levelOrder = (preorder: number[]): number[] => {
  const levels: number[][] = [];
  const place = (values: number[], depth: number) => {
    const [root, ...rest] = values;
    if (root === undefined) return;
    levels[depth] = [...(levels[depth] ?? []), root];
    place(
      rest.filter((value) => value < root),
      depth + 1
    );
    place(
      rest.filter((value) => value > root),
      depth + 1
    );
  };
  place(preorder, 0);
  return levels.flat();
};

/** Opens avl.c the first time it's called. Throws if the browser can't, and the next call tries again. */
export const openAvl: () => AvlProgram = pageProgram({
  file: 'avl.c',
  wasm: avlWasm,
  build: (values) => levelOrder(values).map((value) => ['insert', value]),
  stepsFor({ tree }) {
    if (tree === null) throw new Error('avl.c has no tree annotation.');
    return (run, operation) => avlSteps(run, operation, tree);
  },
});
