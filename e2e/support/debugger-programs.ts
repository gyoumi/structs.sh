/**
 * The programs in e2e/programs/ whose drawing at every step is recorded in e2e/fixtures/debugger-steps/
 * (docs/structs-compiler.md, section 13): every one that draws something and ends by itself, and the
 * ones written for what those don't reach.
 */
import type { Drawn } from './debugger-picture';

/** Steps whose right drawing was worked out by hand from the C and the spec, because today's is wrong. */
export type ByHand = {
  /** Why today's drawing is wrong, and what the recording holds instead. */
  reason: string;
  /** By step number (1-based): the line the step is on, and what should be drawn there. */
  steps: Record<number, { line: number; drawn: Drawn }>;
};

export type DebuggerProgram = {
  file: string;
  /** Lines typed into the console, then Ctrl+D, when the editor first highlights `line`. */
  input?: { line: number; lines: string[] };
  byHand?: ByHand;
};

/** circular.c's 1 -> 2 -> 3 with 3 pointing back at 1, and these names. */
const circle = (line: number, names: string[]): { line: number; drawn: Drawn } => ({
  line,
  drawn: { list: { nodes: ['1', '2', '3'], arrows: ['1 -> 2', '2 -> 3', '3 -> 1'], names } },
});

export const DEBUGGER_PROGRAMS: DebuggerProgram[] = [
  { file: 'append.c' },
  { file: 'bst.c' },
  { file: 'delete.c' },
  { file: 'dlist.c' },
  { file: 'letters.c' },
  { file: 'linked_list.c' },
  { file: 'loop_prepend.c' },
  { file: 'real_zero.c' },
  { file: 'rotate.c' },
  { file: 'tree_and_list.c' },
  { file: 'tree_names.c' },
  { file: 'typedef_names.c' },
  { file: 'list_middle.c' },
  { file: 'two_lists.c' },
  { file: 'shared_next.c' },
  {
    file: 'circular.c',
    byHand: {
      reason:
        'From step 15 to step 21 the list is circular: no node has a NULL next. The list layout ' +
        '(linkedListLayout.ts, buildRootedTree) throws "This list has no node with a NULL next", the page logs it ' +
        'as a console error, and the canvas keeps the drawing of the step before, with no arrow from 3 back to 1 ' +
        'and no name for curr. These steps hold what should be drawn, worked out from the C, and no places, as ' +
        'there is no layout for a circle yet.',
      steps: {
        15: circle(21, ['head: 1']),
        16: circle(22, ['curr: 2', 'head: 1']),
        17: circle(23, ['curr: 2', 'head: 1']),
        18: circle(22, ['curr: 3', 'head: 1']),
        19: circle(23, ['curr: 3', 'head: 1']),
        20: circle(22, ['curr: 1', 'head: 1']),
        21: circle(25, ['curr: 1', 'head: 1']),
      },
    },
  },
  { file: 'free_list.c' },
  { file: 'tree_delete.c' },
  { file: 'tree_join.c' },
  { file: 'tree_search.c' },
  { file: 'tree_free.c' },
  { file: 'tree_parent.c' },
  { file: 'tree_to_list.c' },
  { file: 'null_crash.c' },
  { file: 'read_input.c', input: { line: 23, lines: ['4', '2', '6'] } },
];

/** The most steps any of them takes, with room to spare. */
export const MAX_STEPS = 80;
