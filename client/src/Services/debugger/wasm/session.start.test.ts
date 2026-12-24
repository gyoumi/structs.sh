import { describe, expect, it } from 'vitest';
import { compileAndInstrument, compileSession } from './instrumenter';
import { openSession } from './session';
import { CLANG_TIMEOUT } from './__tests__/recordingTestKit';

// openSession calls the `start` function once and fails, naming it, when it
// can't give a root: "`linked_list.c`, and a session with a list (step 5b)" in
// docs/structs-compiler.md. Needs the instrumenter built first:
// `pnpm run instrumenter` from the repo root.

/**
 * A list program whose start function, make_list, is `start` (its whole
 * definition). length uses both structs, so the debug info has them whatever
 * make_list does.
 */
const program = (start: string, op = '') =>
  [
    '#include <stdio.h>',
    '#include <stdlib.h>',
    '//@structs list(struct node, value: value, next: next)',
    '//@structs start(make_list)',
    op,
    'struct node { int value; struct node *next; };',
    'struct list { struct node *head; };',
    'int length(struct list *list) {',
    '    int n = 0;',
    '    for (struct node *c = list->head; c != NULL; c = c->next) n++;',
    '    return n;',
    '}',
    start,
    '',
  ].join('\n');

const compiled = async (name: string, source: string) => {
  const result = await compileSession(name, source);
  if (!result.ok) throw new Error(`${name} didn't compile with compileSession: ${result.errors}`);
  return result.wasm;
};

const GOOD_START = `struct list *make_list(void) {
    struct list *list = malloc(sizeof(struct list));
    list->head = NULL;
    return list;
}`;

describe('openSession: a start function that can’t give a root', () => {
  it.each([
    {
      what: 'takes a parameter',
      start: `struct list *make_list(int size) {
    struct list *list = malloc(sizeof(struct list));
    list->head = NULL;
    return list;
}`,
    },
    {
      what: 'returns nothing',
      start: `void make_list(void) {
    malloc(sizeof(struct list));
}`,
    },
    {
      what: 'returns NULL',
      start: `struct list *make_list(void) {
    return NULL;
}`,
    },
    {
      what: 'crashes, dereferencing NULL',
      start: `struct list *make_list(void) {
    struct list *list = NULL;
    list->head = NULL;
    return list;
}`,
    },
    {
      what: 'reads input',
      start: `struct list *make_list(void) {
    struct list *list = malloc(sizeof(struct list));
    scanf("%p", (void **)&list->head);
    return list;
}`,
    },
    {
      what: 'calls exit',
      start: `struct list *make_list(void) {
    exit(2);
}`,
    },
  ])(
    'fails, naming make_list, when it $what',
    async ({ what, start }) => {
      const wasm = await compiled('start.c', program(start));
      expect(
        () => openSession(wasm),
        `start.c, //@structs start(make_list), where make_list ${what}: openSession throws naming make_list\n${start}`
      ).toThrow(/make_list/);
    },
    CLANG_TIMEOUT
  );

  it(
    'fails, naming make_list, when it hits the statement limit',
    async () => {
      const start = `struct list *make_list(void) {
    int i = 0;
    while (1) {
        i++;
    }
    return NULL;
}`;
      const wasm = await compiled('start_loops.c', program(start));
      expect(
        () => openSession(wasm, { statementLimit: 200 }),
        `start_loops.c, make_list loops forever over two lines, with a statement limit of 200: openSession throws naming make_list`
      ).toThrow(/make_list/);
    },
    CLANG_TIMEOUT
  );

  it(
    'fails, naming make_list, when it isn’t exported',
    async () => {
      const result = await compileAndInstrument(
        'with_main.c',
        `${program(GOOD_START)}int main(void) {\n    return make_list() == NULL;\n}\n`
      );
      if (!result.ok) throw new Error(result.errors);
      expect(
        () => openSession(result.wasm),
        'with_main.c, compiled with a main by compileAndInstrument, so make_list isn’t exported: openSession throws naming make_list'
      ).toThrow(/make_list/);
    },
    CLANG_TIMEOUT
  );

  it(
    'opens on a start function that returns a struct list',
    async () => {
      const wasm = await compiled('good_start.c', program(GOOD_START));
      const session = openSession(wasm);
      expect(
        session.root(),
        'good_start.c, make_list returning a malloc’d struct list: root()'
      ).toMatch(/^0x[0-9a-f]+$/);
    },
    CLANG_TIMEOUT
  );
});

describe('openSession: an operation with a root argument', () => {
  const PUSH = `void push(int value, struct list *list, int extra) {
    list->head = NULL;
}`;

  it.each([
    [
      'takes three parameters but is given the root and one int',
      '//@structs op(push, "Push", value: int, list: root)',
    ],
    [
      'takes three parameters but is given the root and three ints',
      '//@structs op(push, "Push", value: int, list: root, a: int, b: int)',
    ],
  ])(
    'fails, naming the function, when it %s',
    async (what, op) => {
      const wasm = await compiled('push.c', program(`${GOOD_START}\n${PUSH}`, op));
      expect(
        () => openSession(wasm),
        `push.c, push(int, struct list *, int) annotated ${op}: openSession throws naming push`
      ).toThrow(/push/);
    },
    CLANG_TIMEOUT
  );

  it(
    'opens when it is given the root and two ints, the root in the middle',
    async () => {
      const op = '//@structs op(push, "Push", value: int, list: root, extra: int)';
      const wasm = await compiled('push.c', program(`${GOOD_START}\n${PUSH}`, op));
      const session = openSession(wasm);
      const run = session.call('push', 1, 2);
      expect(
        Object.fromEntries(
          ['value', 'list', 'extra'].map((name) => [name, run.steps[0]?.variables[name]?.value])
        ),
        `push.c, ${op}: call('push', 1, 2), its parameters on its first step`
      ).toEqual({ value: 1, list: session.root(), extra: 2 });
    },
    CLANG_TIMEOUT
  );
});
