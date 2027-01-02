import { expect, it } from 'vitest';
import { CLANG_TIMEOUT, describeStep, record } from './__tests__/recordingTestKit';

// Section 12 of docs/structs-compiler.md. Needs the instrumenter built first:
// `pnpm run instrumenter` from the repo root.

const COPY_FROM_NULL = `#include <stdlib.h>
struct big { int values[32]; };
struct big *get_null(void) { return NULL; }
int main(void) {
    struct big *copy = malloc(sizeof *copy);
    *copy = *get_null();
    return 0;
}`;

it(
  'leaves a struct unset when copying to it crashes on a NULL source',
  async () => {
    const { steps, end } = await record('main.c', COPY_FROM_NULL);
    const context = `*copy = *get_null() on line 6: ${describeStep(steps, steps.length - 1)}, the step it crashed on`;
    expect(end, 'copying a struct from NULL: how the run ended').toEqual({
      crashed: 'NULL pointer dereference',
    });
    expect(steps.at(-1)!.line, `${context}: its line`).toBe(6);
    const [copy] = Object.values(steps.at(-1)!.heap);
    expect(copy.value.values.unset, `${context}: whether copy->values is unset`).toBe(true);
  },
  CLANG_TIMEOUT
);
