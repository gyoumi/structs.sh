import bstWasm from './bst.c?session';
import {
  openSession,
  type OperationEnd,
  type Session,
} from '../../../Services/debugger/wasm/session';
import { type BstStep, bstSteps } from './bstSteps';

export type BstOperation =
  | 'insert'
  | 'delete'
  | 'rotate_left'
  | 'rotate_right'
  | 'inorder_traversal'
  | 'preorder_traversal'
  | 'postorder_traversal';

export type BstProgram = {
  /** The operation's C, as the code panel shows it. */
  code(operation: BstOperation): string;
  /** Runs `operation` on the tree that inserting `values` in order builds. */
  run(operation: BstOperation, values: number[], ...args: number[]): BstStep[];
};

const programOf = (session: Session): BstProgram => {
  const { tree } = session.visual;
  if (tree === null) throw new Error('bst.c has no tree annotation.');
  const empty = session.snapshot();
  const operationOf = (operation: BstOperation) => {
    const found = session.visual.operations.find(({ function: name }) => name === operation);
    if (!found) throw new Error(`bst.c has no ${operation} operation.`);
    return found;
  };
  const mustReturn = (operation: BstOperation, end: OperationEnd) => {
    if ('returned' in end) return;
    throw new Error(`bst.c's ${operation} didn't return: ${JSON.stringify(end)}`);
  };
  return {
    code: (operation) => operationOf(operation).code,
    run(operation, values, ...args) {
      const visual = operationOf(operation);
      session.restore(empty);
      values.forEach((value) => mustReturn('insert', session.apply('insert', value)));
      const run = session.call(operation, ...args);
      mustReturn(operation, run.end);
      return bstSteps(run, visual, tree);
    },
  };
};

let program: BstProgram | null = null;

/** Opens bst.c the first time it's called. Throws if the browser can't, and the next call tries again. */
export const openBst = (): BstProgram => {
  program ??= programOf(openSession(bstWasm));
  return program;
};
