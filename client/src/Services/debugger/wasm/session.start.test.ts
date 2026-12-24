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
      what: 'returns a double, 1.5',
      start: `double make_list(void) {
    return 1.5;
}`,
    },
    {
      what: 'returns (struct list *)1',
      start: `struct list *make_list(void) {
    return (struct list *)1;
}`,
    },
    {
      what: 'returns the address of a static struct list',
      start: `static struct list fixed;
struct list *make_list(void) {
    fixed.head = NULL;
    return &fixed;
}`,
    },
    {
      what: 'returns an address inside a block it mallocs, not its start',
      start: `struct list *make_list(void) {
    char *block = malloc(2 * sizeof(struct list));
    struct list *list = (struct list *)(block + sizeof(struct list));
    list->head = NULL;
    return list;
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

describe('openSession: start runs once', () => {
  // stamp copies make_list's count of its own calls into the head node, and
  // peek reads the head node, so the count shows on peek's first step.
  const COUNTS = program(
    `static int calls = 0;
struct list *make_list(void) {
    calls++;
    struct list *list = malloc(sizeof(struct list));
    list->head = malloc(sizeof(struct node));
    list->head->value = calls;
    list->head->next = NULL;
    return list;
}
void stamp(struct list *list) {
    list->head->value = calls;
}
int peek(struct list *list) {
    return list->head->value;
}
void push(int value, struct list *list) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->next = list->head;
    list->head = n;
}`,
    [
      '//@structs op(stamp, "Stamp", list: root)',
      '//@structs op(peek, "Peek", list: root)',
      '//@structs op(push, "Push", value: int, list: root)',
    ].join('\n')
  );

  it(
    'calls start once per openSession, whatever the session does after',
    async () => {
      const wasm = await compiled('counts.c', COUNTS);
      const session = openSession(wasm);
      const root = session.root();
      const headValue = (what: string) => {
        const run = session.call('peek');
        expect(run.end, `counts.c, ${what}: peek()`).toEqual({ returned: true });
        const { heap } = run.steps[0];
        const head = heap[root!]?.value.head.value as string;
        return heap[head]?.value.value.value;
      };
      expect(
        headValue('just opened'),
        'counts.c, just opened: the count make_list put in its head node'
      ).toBe(1);

      session.apply('stamp');
      expect(
        headValue('after apply stamp'),
        'counts.c, apply stamp: make_list’s count of its calls'
      ).toBe(1);
      session.call('push', 5);
      session.apply('push', 6);
      const snapshot = session.snapshot();
      session.call('push', 7);
      session.restore(snapshot);
      session.apply('stamp');
      expect(
        headValue('after call push 5, apply push 6, snapshot, call push 7, restore, apply stamp'),
        'counts.c, after pushes, a snapshot and a restore, then stamp: make_list’s count of its calls'
      ).toBe(1);
      session.restore(snapshot);
      session.call('stamp');
      expect(
        headValue('after a second restore and call stamp'),
        'counts.c, after a second restore, then stamp: make_list’s count of its calls'
      ).toBe(1);
      expect(session.root(), 'counts.c, after it all: root()').toBe(root);

      const second = openSession(wasm);
      second.call('stamp');
      const run = second.call('peek');
      const head = run.steps[0].heap[second.root()!]?.value.head.value as string;
      expect(
        run.steps[0].heap[head]?.value.value.value,
        'counts.c, a second session on the same wasm, then stamp: its own count of make_list’s calls'
      ).toBe(1);
    },
    CLANG_TIMEOUT
  );
});

describe('compileSession: what separates an annotation’s words', () => {
  const PUSH_OP = '//@structs op(push, "Push", value: int, list: root)';
  const PUSH = `void push(int value, struct list *list) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->next = list->head;
    list->head = n;
}`;
  /** program() with line 4, `//@structs start(make_list)`, as `start`, and `op` on line 5. */
  const spaced = (start: string, op: string) =>
    program(`${GOOD_START}\n${PUSH}`, op).replace('//@structs start(make_list)', start);

  it.each([
    {
      what: 'a no-break space after `(` in start, on line 4',
      start: '//@structs start(\u00a0make_list)',
      op: PUSH_OP,
      line: 4,
      code: 'U+00A0',
    },
    {
      what: 'a no-break space after `(` in op, on line 5',
      start: '//@structs start(make_list)',
      op: '//@structs op(\u00a0push, "Push", value: int, list: root)',
      line: 5,
      code: 'U+00A0',
    },
    {
      what: 'a no-break space between `//@structs ` and start, on line 4',
      start: '//@structs \u00a0start(make_list)',
      op: PUSH_OP,
      line: 4,
      code: 'U+00A0',
    },
    {
      what: 'a form feed after `(` in start, on line 4',
      start: '//@structs start(\u000cmake_list)',
      op: PUSH_OP,
      line: 4,
      code: 'U+000C',
    },
  ])(
    'fails for $what, giving its code',
    async ({ what, start, op, line, code }) => {
      const result = await compileSession('spaced.c', spaced(start, op));
      expect(result.ok, `spaced.c with ${what}: compileSession succeeds?`).toBe(false);
      if (result.ok) return;
      expect(result.errors, `spaced.c with ${what}: the error names line ${line}`).toContain(
        `line ${line}: `
      );
      expect(result.errors, `spaced.c with ${what}: the error gives ${code}`).toContain(code);
    },
    CLANG_TIMEOUT
  );

  it(
    'compiles, exports and opens with tabs between the words',
    async () => {
      const source = spaced(
        '//@structs\tstart(\tmake_list\t)',
        '\t//@structs\top(\tpush,\t"Push",\tvalue:\tint,\tlist:\troot\t)'
      );
      const session = openSession(await compiled('tabs.c', source));
      expect(session.root(), 'tabs.c, start(make_list) with tabs: root()').toMatch(/^0x[0-9a-f]+$/);
      const run = session.call('push', 3);
      expect(run.end, 'tabs.c, op(push) with tabs: call push(3)').toEqual({ returned: true });
      expect(run.steps[0]?.variables.list?.value, 'tabs.c: push(3)’s list parameter, root()').toBe(
        session.root()
      );
    },
    CLANG_TIMEOUT
  );
});

describe('compileSession: an annotation in a block comment', () => {
  it(
    'names nothing, so a function it names needn’t exist',
    async () => {
      const source = program(GOOD_START).replace(
        '//@structs start(make_list)',
        '//@structs start(make_list)\n/*\n//@structs op(gone, "Gone")\n*/'
      );
      const session = openSession(await compiled('comment.c', source));
      expect(
        session.visual.operations.map((op) => op.function),
        'comment.c, `//@structs op(gone, "Gone")` inside /* */ and no gone defined: the operations'
      ).toEqual([]);
      expect(session.root(), 'comment.c: root(), from make_list').toMatch(/^0x[0-9a-f]+$/);
    },
    CLANG_TIMEOUT
  );
});
