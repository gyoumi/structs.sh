import { compileSession } from '../instrumenter';
import type { OperationRun, Session } from '../session';

// A small table of keys with a second array of flags, for the tests of the `state` part of
// `//@structs array(...)` (step 10a, section 27 of docs/structs-compiler.md).

/** What a program's flags are declared as, and what its annotation says about them. */
export type FlagKind = {
  /** The type `table.flags` points to. */
  element: string;
  /** Declarations that `element` needs, on one line. */
  declares?: string;
  /** Whether the annotation has `state: flags`. */
  annotated?: boolean;
};

/** Every variant has the same lines, so two programs' steps can be compared. */
export const tableProgram = ({ element, declares = '', annotated = true }: FlagKind) =>
  `#include <stdlib.h>
${declares}
struct table {
    int size;
    int *keys;
    ${element} *flags;
};
//@structs array(struct table, ${annotated ? 'state: flags, ' : ''}data: keys, size: size)
//@structs start(make_table)
struct table *make_table(void) {
    struct table *t = malloc(sizeof(struct table));
    t->size = 0;
    t->keys = NULL;
    t->flags = NULL;
    return t;
}
//@structs op(allocate, "Allocate", t: root, n: int)
void allocate(struct table *t, int n) {
    t->size = n;
    t->keys = calloc(n, sizeof(int));
    t->flags = calloc(n, sizeof(${element}));
}
//@structs op(put, "Put", t: root, at: int, key: int, flag: int)
void put(struct table *t, int at, int key, int flag) {
    int before = at;
    t->keys[at] = key;
    int between = before;
    t->flags[at] = flag;
    int after = between;
    (void)after;
}
//@structs op(look, "Look", t: root, at: int)
int look(struct table *t, int at) {
    int flag = t->flags[at] == 1;
    int key = t->keys[at];
    int both = t->flags[0] == 1 && t->keys[at] == key && t->flags[at] == 1 && t->keys[0] == key;
    return flag + key + both;
}
//@structs op(shorten, "Shorten", t: root, n: int)
void shorten(struct table *t, int n) {
    ${element} *old = t->flags;
    t->flags = malloc(n * sizeof(${element}));
    free((void *)old);
    int done = 1;
    (void)done;
}
//@structs op(drop, "Drop", t: root, which: int)
void drop(struct table *t, int which) {
    if (which == 0) t->keys = NULL;
    if (which == 1) t->flags = NULL;
    int done = 1;
    (void)done;
}
//@structs op(join, "Join", t: root)
void join(struct table *t) {
    char *block = calloc(t->size, sizeof(int) + sizeof(${element}));
    t->keys = (int *)block;
    t->flags = (${element} *)(block + t->size * sizeof(int));
}
//@structs op(toggle, "Toggle", t: root, times: int, by: int)
void toggle(struct table *t, int times, int by) {
    for (int i = 0; i < times; i++) {
        t->flags[i % t->size] = (t->flags[i % t->size] + by) % 2;
    }
}
`;

export const compile = async (name: string, source: string) => {
  const result = await compileSession(name, source);
  if (!result.ok) throw new Error(`${name} didn't compile with compileSession: ${result.errors}`);
  return result.wasm;
};

/** The 1-based line of the first line of `source` with `text` in it. */
export const lineWith = (source: string, text: string) => {
  const index = source.split('\n').findIndex((line) => line.includes(text));
  if (index < 0) throw new Error(`test setup: no line has ${text}`);
  return index + 1;
};

/** Each step as `function:line values/states reads`, for messages. */
export const describeRun = (run: OperationRun) =>
  [
    ...run.steps.map(
      ({ function: name, line, array }) =>
        `  ${name}:${line} values ${JSON.stringify(array?.values)} states ${JSON.stringify(array?.states)} reads ${JSON.stringify(array?.reads)}`
    ),
    `  → ${JSON.stringify(run.end)} array ${JSON.stringify(run.array)} arrayStates ${JSON.stringify(run.arrayStates)}`,
  ].join('\n');

/** The run's one step on `line`. */
export const stepOn = (run: OperationRun, line: number) => {
  const found = run.steps.filter((step) => step.line === line);
  if (found.length !== 1) {
    throw new Error(`${found.length} steps on line ${line}, expected 1:\n${describeRun(run)}`);
  }
  return found[0];
};

/** Applies operations, each of which has to return. */
export const applyAll = (session: Session, operations: readonly [string, ...number[]][]) =>
  operations.forEach(([operation, ...args]) => {
    const end = session.apply(operation, ...args);
    if (!('returned' in end)) {
      throw new Error(`test setup: ${operation}(${args.join(', ')}) ended ${JSON.stringify(end)}`);
    }
  });
