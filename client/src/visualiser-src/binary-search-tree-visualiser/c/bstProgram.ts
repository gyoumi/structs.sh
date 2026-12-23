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

export type BstLoadState =
  | { status: 'opening'; attempt: number }
  | { status: 'open'; program: BstProgram }
  | { status: 'failed'; attempt: number };

export type BstLoadEvent =
  | { type: 'opened'; attempt: number; program: BstProgram }
  | { type: 'failed'; attempt: number }
  | { type: 'retry' };

/** Pure. A result from an earlier attempt, or an event the state has no use for, returns the same state. */
export const bstLoadReducer = (state: BstLoadState, event: BstLoadEvent): BstLoadState => {
  switch (event.type) {
    case 'opened':
      return state.status === 'opening' && state.attempt === event.attempt
        ? { status: 'open', program: event.program }
        : state;
    case 'failed':
      return state.status === 'opening' && state.attempt === event.attempt
        ? { status: 'failed', attempt: event.attempt }
        : state;
    case 'retry':
      return state.status === 'failed' ? { status: 'opening', attempt: state.attempt + 1 } : state;
    default:
      return event satisfies never;
  }
};

const howItEnded = (end: Exclude<OperationEnd, { returned: true }>) => Object.keys(end)[0];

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
    throw new Error(`bst.c's ${operation} didn't return: it ended with ${howItEnded(end)}.`);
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

let state: BstLoadState = { status: 'opening', attempt: 1 };

const dispatch = (event: BstLoadEvent) => {
  state = bstLoadReducer(state, event);
};

const startAttempt = (attempt: number): Promise<BstProgram> => {
  const opened = openSession(bstWasm).then(programOf);
  opened.then(
    (program) => dispatch({ type: 'opened', attempt, program }),
    () => dispatch({ type: 'failed', attempt })
  );
  return opened;
};

let opening = startAttempt(1);

export const bstLoadState = (): BstLoadState => state;

/**
 * Resolves once the program is open, and rejects if this attempt fails. While
 * opening, every call shares the attempt. After a failure, a call starts another.
 */
export const openBst = (): Promise<BstProgram> => {
  switch (state.status) {
    case 'open':
      return Promise.resolve(state.program);
    case 'opening':
      return opening;
    case 'failed': {
      const attempt = state.attempt + 1;
      dispatch({ type: 'retry' });
      opening = startAttempt(attempt);
      return opening;
    }
    default:
      return state satisfies never;
  }
};
