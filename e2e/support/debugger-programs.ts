/**
 * The programs in e2e/programs/ whose drawing at every step is recorded in e2e/fixtures/debugger-steps/
 * (docs/structs-compiler.md, section 13): every one that draws something and ends by itself, and the
 * ones written for what those don't reach.
 */
export type DebuggerProgram = {
  file: string;
  /** Lines typed into the console, then Ctrl+D, when the editor first highlights `line`. */
  input?: { line: number; lines: string[] };
};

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
  { file: 'typedef_next.c' },
  { file: 'typedef_value.c' },
  { file: 'list_middle.c' },
  { file: 'two_lists.c' },
  { file: 'shared_next.c' },
  { file: 'shared_next_lists.c' },
  { file: 'circular.c' },
  { file: 'free_list.c' },
  { file: 'freed_next.c' },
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
