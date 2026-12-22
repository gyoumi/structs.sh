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
