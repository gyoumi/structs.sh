import { expect, it } from 'vitest';
import { compileSession } from './instrumenter';
import { openSession } from './session';
import { CLANG_TIMEOUT } from './__tests__/recordingTestKit';

const READS_INPUT = `#include <stdio.h>
#include <stdlib.h>
//@structs op(read_value, "Read value")
struct node { int value; };
struct node *read_value(struct node *node) {
    struct node *n = malloc(sizeof(struct node));
    scanf("%d", &n->value);
    return n;
}
`;

it(
  'stops an operation that reads input, as a session has none, and changes nothing',
  async () => {
    const compiled = await compileSession('reads_input.c', READS_INPUT);
    if (!compiled.ok) throw new Error(compiled.errors);
    const session = await openSession(compiled.wasm);
    const run = session.call('read_value');

    expect(run.end, 'read_value(), which calls scanf on line 7: end').toEqual({
      crashed: expect.stringContaining('input'),
    });
    expect(run.steps.at(-1)?.line, 'read_value(): line of its last step, the scanf').toBe(7);
    expect(session.root(), 'after read_value() stopped: root(), still an empty tree').toBeNull();
  },
  CLANG_TIMEOUT
);

const EXITS = `#include <stdlib.h>
//@structs op(leave, "Leave")
struct node { int value; };
struct node *leave(struct node *node) {
    malloc(sizeof(struct node));
    exit(3);
}
`;

it.each([
  {
    what: 'reads input',
    file: 'reads_input.c',
    source: READS_INPUT,
    operation: 'read_value',
    says: 'input',
  },
  { what: 'calls exit(3)', file: 'exits.c', source: EXITS, operation: 'leave', says: 'exit(3)' },
])(
  'apply ends an operation that $what as call does, and changes nothing',
  async ({ file, source, operation, says }) => {
    const compiled = await compileSession(file, source);
    if (!compiled.ok) throw new Error(compiled.errors);
    const called = openSession(compiled.wasm).call(operation).end;
    const session = openSession(compiled.wasm);
    const before = session.snapshot();

    expect(called, `${file}: call('${operation}').end, which can't return`).toEqual({
      crashed: expect.stringContaining(says),
    });
    expect(
      session.apply(operation),
      `${file}: apply('${operation}'), against call('${operation}').end`
    ).toEqual(called);
    expect(
      session.snapshot(),
      `${file}: the session's memory, allocations and root after apply('${operation}')`
    ).toEqual(before);
  },
  CLANG_TIMEOUT
);
