import { beforeAll, describe, expect, it } from 'vitest';
import { compileSession } from './instrumenter';
import type { Recording, Step } from './recording';
import { openSession } from './session';
import { CLANG_TIMEOUT, describeHeap, fixture, record } from './__tests__/recordingTestKit';
import {
  describeAt,
  entryOf,
  fieldsWithUnsetKey,
  rawValuesOf,
  statesOf,
  stepIndexAt,
} from './__tests__/unsetTestKit';

// `unset` on memory that free gave back and malloc gave out again, and on
// memory realloc grows, shrinks or moves (docs/structs-compiler.md, section
// 12), and its absence from a session's steps. Each test first checks from
// the recorded addresses and values that the program did what it's meant to,
// so a failure there isn't blamed on the recorder.

const REUSE = `#include <stdlib.h>
struct node { int value; struct node *left; struct node *right; };
struct pair { int a; int b; };
struct quad { int a; int b; int c; int d; };
int main(void) {
    struct node *old = malloc(sizeof *old);
    old->value = 5;
    old->left = NULL;
    old->right = NULL;
    free(old); // @before-free
    struct node *reused = malloc(sizeof *reused);
    old = NULL;
    reused->value = 0; // @reused
    struct pair *p = malloc(sizeof *p); // @reused-zero
    p->a = 1;
    struct quad *grown = realloc(p, sizeof(struct quad)); // @before-grow
    p = NULL;
    grown->c = 3; // @grown
    grown->d = 4;
    struct pair *shrunk = realloc(grown, sizeof(struct pair));
    grown = NULL;
    struct quad *regrown = realloc(shrunk, sizeof(struct quad)); // @shrunk
    shrunk = NULL;
    struct pair *moving = malloc(sizeof *moving); // @regrown
    moving->a = 1;
    struct pair *blocker = malloc(sizeof *blocker);
    blocker->a = 2;
    blocker->b = 2;
    struct quad *moved = realloc(moving, 4 * sizeof(struct quad)); // @before-move
    moving = NULL;
    return 0; // @moved
}`;

const pointerAt = (step: Step, variable: string) => step.variables[variable]?.value as string;

describe('recordRun: unset in memory reused after free, and through realloc', () => {
  let recording: Recording;
  beforeAll(async () => {
    recording = await record('reuse.c', REUSE);
  }, CLANG_TIMEOUT);

  const stepAt = (marker: string) => recording.steps[stepIndexAt(recording, REUSE, marker)];

  it('ran to the end', () => {
    expect(recording.end, 'reuse.c: how it ended').toEqual({ exitCode: 0 });
  });

  it('starts again with nothing written when malloc gives out memory free took back, garbage and all', () => {
    const freed = stepAt('before-free');
    const step = stepAt('reused');
    const oldAddress = pointerAt(freed, 'old');
    expect(
      pointerAt(step, 'reused'),
      `reuse.c: precondition, not the recorder: malloc after free(old) gave the same address (old was ${oldAddress}, ${describeAt(step, 'reused', 'reused')})`
    ).toBe(oldAddress);
    const garbage = Object.entries(rawValuesOf(entryOf(step, 'reused')) ?? {}).filter(
      ([, value]) => value !== 0 && value !== '0x0'
    );
    expect(
      garbage.length,
      `reuse.c: precondition, not the recorder: what old left in the reused memory (value 5, or free's own bookkeeping) is still there, as fields not 0, at ${describeAt(step, 'reused', 'reused')}`
    ).toBeGreaterThan(0);
    expect(
      statesOf(entryOf(step, 'reused')),
      `reuse.c ${describeAt(step, 'reused', 'reused')}: nothing written since this malloc`
    ).toEqual({
      value: 'unset',
      left: 'unset',
      right: 'unset',
    });

    const after = stepAt('reused-zero');
    expect(
      statesOf(entryOf(after, 'reused')),
      `reuse.c ${describeAt(after, 'reused-zero', 'reused')}: after reused->value = 0`
    ).toEqual({
      value: 'set',
      left: 'unset',
      right: 'unset',
    });
    expect(
      entryOf(after, 'reused')?.value.value?.value,
      `reuse.c ${describeAt(after, 'reused-zero', 'reused')}: reused->value`
    ).toBe(0);
  });

  it('keeps what was written when realloc grows a block in place, and leaves the bytes it adds unset', () => {
    const before = stepAt('before-grow');
    const step = stepAt('grown');
    expect(
      pointerAt(step, 'grown'),
      `reuse.c: precondition, not the recorder: realloc(p, 16) grew in place (p was ${pointerAt(before, 'p')}, ${describeAt(step, 'grown', 'grown')})`
    ).toBe(pointerAt(before, 'p'));
    expect(
      statesOf(entryOf(before, 'p')),
      `reuse.c ${describeAt(before, 'before-grow', 'p')}: p->a written, p->b never`
    ).toEqual({ a: 'set', b: 'unset' });
    expect(
      statesOf(entryOf(step, 'grown')),
      `reuse.c ${describeAt(step, 'grown', 'grown')}: a kept as written, b kept unset, c and d added by realloc`
    ).toEqual({
      a: 'set',
      b: 'unset',
      c: 'unset',
      d: 'unset',
    });
  });

  it('forgets what was written past the smaller size when realloc shrinks a block, even when it grows back', () => {
    const grown = stepAt('grown');
    const shrunk = stepAt('shrunk');
    const regrown = stepAt('regrown');
    const address = pointerAt(grown, 'grown');
    expect(
      [pointerAt(shrunk, 'shrunk'), pointerAt(regrown, 'regrown')],
      `reuse.c: precondition, not the recorder: realloc shrank grown (${address}) to 8 bytes and grew it back to 16 in place`
    ).toEqual([address, address]);
    expect(
      rawValuesOf(entryOf(regrown, 'regrown')),
      `reuse.c: precondition, not the recorder: the 3 written to c before the shrink is still in memory (d holds malloc's bookkeeping), at ${describeAt(regrown, 'regrown', 'regrown')}`
    ).toMatchObject({ a: 1, c: 3 });
    expect(
      statesOf(entryOf(shrunk, 'shrunk')),
      `reuse.c ${describeAt(shrunk, 'shrunk', 'shrunk')}: shrunk to a pair`
    ).toEqual({ a: 'set', b: 'unset' });
    expect(
      statesOf(entryOf(regrown, 'regrown')),
      `reuse.c ${describeAt(regrown, 'regrown', 'regrown')}: c and d are bytes this realloc added, so unset though c still holds the 3 written before the shrink`
    ).toEqual({ a: 'set', b: 'unset', c: 'unset', d: 'unset' });
  });

  it('keeps what was written, and what wasn’t, when realloc moves a block', () => {
    const before = stepAt('before-move');
    const step = stepAt('moved');
    expect(
      pointerAt(step, 'moved') !== pointerAt(before, 'moving'),
      `reuse.c: precondition, not the recorder: realloc(moving, 64) moved it, as blocker sits after it (moving was ${pointerAt(before, 'moving')}, ${describeAt(step, 'moved', 'moved')})`
    ).toBe(true);
    expect(
      statesOf(entryOf(step, 'moved')),
      `reuse.c ${describeAt(step, 'moved', 'moved')}: a was written before the move and b wasn't, though realloc copied both; c and d are new`
    ).toEqual({ a: 'set', b: 'unset', c: 'unset', d: 'unset' });
  });
});

describe('openSession: a session’s steps never have unset', () => {
  // fixtures/session_tree.c: create_node mallocs n on line 18 and writes its
  // fields on lines 19-21, so on line 19 n is a node nothing has written.
  it(
    'leaves unset out of every field, also of a node just malloc’d',
    async () => {
      const compiled = await compileSession('session_tree.c', fixture('session_tree.c'));
      if (!compiled.ok) throw new Error(compiled.errors);
      const session = openSession(compiled.wasm);
      const runs = [0, 5, 3].map((value) => ({ value, run: session.call('insert', value) }));
      const steps = runs.flatMap(({ run }) => run.steps);

      const fresh = runs[0].run.steps.find((step) => step.line === 19);
      expect(
        fresh && entryOf(fresh, 'n')?.typeName,
        `session_tree.c insert(0): precondition, not the recorder: at create_node's line 19 n's node is on the heap before any field is written (${fresh ? describeHeap(fresh) : 'no step on line 19'})`
      ).toBe('struct node');
      expect(
        fieldsWithUnsetKey(steps),
        'session_tree.c, a session that inserts 0, 5 and 3: fields with an unset key, at any step'
      ).toEqual([]);
    },
    CLANG_TIMEOUT
  );
});
