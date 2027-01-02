import { beforeAll, describe, expect, it } from 'vitest';
import type { Recording } from './recording';
import { CLANG_TIMEOUT, record } from './__tests__/recordingTestKit';
import {
  badUnsetKeys,
  describeAt,
  entryOf,
  fieldsWithUnsetKey,
  rawValuesOf,
  stateOf,
  statesOf,
  stepIndexAt,
} from './__tests__/unsetTestKit';

// A field that was never written has `unset: true` (docs/structs-compiler.md,
// section 12): each row of its table, and memory written by scanf, memset,
// calloc, fread and a struct assignment. A step is the state before its line
// runs, so a write shows on the step after its line. Memory reused after
// free, and realloc, are in recording.unsetReuse.test.ts.

const WRITES = `#include <stdio.h>
#include <stdlib.h>
#include <string.h>
struct node { int value; struct node *left; struct node *right; };
struct word { char text[8]; struct word *left; struct word *right; };
struct raw { char head[4]; char tail[4]; struct raw *next; };
int main(void) {
    struct raw *bytes = malloc(sizeof *bytes);
    fread(bytes->head, 1, 8, stdin);
    struct node *fresh = malloc(sizeof *fresh); // @fread
    fresh->left = NULL; // @fresh
    fresh->value = 0; // @left-set
    struct node *typed = malloc(sizeof *typed); // @zero-set
    scanf("%d", &typed->value);
    struct node *filled = malloc(sizeof *filled); // @scanned
    memset(filled, 0, sizeof *filled);
    struct node *cleared = calloc(1, sizeof *cleared); // @memset
    struct word *blank = malloc(sizeof *blank); // @calloc
    struct word *part = malloc(sizeof *part);
    part->text[2] = 'x';
    struct node *copy = malloc(sizeof *copy);
    *copy = *filled;
    return 0; // @end
}`;

const INPUT = 'abcdefgh\n0\n';

const ALL_SET = { value: 'set', left: 'set', right: 'set' };

describe('recordRun: which fields were never written', () => {
  let recording: Recording;
  beforeAll(async () => {
    recording = await record('writes.c', WRITES, { input: { text: INPUT, eof: true } });
  }, CLANG_TIMEOUT);

  const stepAt = (marker: string) => recording.steps[stepIndexAt(recording, WRITES, marker)];

  it('ran to the end', () => {
    expect(recording.end, `writes.c with input ${JSON.stringify(INPUT)}: how it ended`).toEqual({
      exitCode: 0,
    });
  });

  it('marks every field of a node just malloc’d as unset, though fresh memory holds 0', () => {
    const step = stepAt('fresh');
    expect(
      rawValuesOf(entryOf(step, 'fresh')),
      `writes.c ${describeAt(step, 'fresh', 'fresh')}: the values as recorded, all 0 as fresh wasm memory is`
    ).toEqual({
      value: 0,
      left: '0x0',
      right: '0x0',
    });
    expect(
      statesOf(entryOf(step, 'fresh')),
      `writes.c ${describeAt(step, 'fresh', 'fresh')}: nothing written since malloc`
    ).toEqual({
      value: 'unset',
      left: 'unset',
      right: 'unset',
    });
  });

  it('sets a field once a line writes it, a 0 included, and only that field', () => {
    const afterLeft = stepAt('left-set');
    expect(
      statesOf(entryOf(afterLeft, 'fresh')),
      `writes.c ${describeAt(afterLeft, 'left-set', 'fresh')}: after fresh->left = NULL`
    ).toEqual({
      value: 'unset',
      left: 'set',
      right: 'unset',
    });
    const afterZero = stepAt('zero-set');
    expect(
      statesOf(entryOf(afterZero, 'fresh')),
      `writes.c ${describeAt(afterZero, 'zero-set', 'fresh')}: after fresh->value = 0`
    ).toEqual({
      value: 'set',
      left: 'set',
      right: 'unset',
    });
    expect(
      entryOf(afterZero, 'fresh')?.value.value?.value,
      `writes.c ${describeAt(afterZero, 'zero-set', 'fresh')}: fresh->value`
    ).toBe(0);
  });

  it('sets what scanf reads into a node, a 0 here', () => {
    const step = stepAt('scanned');
    expect(
      statesOf(entryOf(step, 'typed')),
      `writes.c ${describeAt(step, 'scanned', 'typed')}: after scanf("%d", &typed->value) reads "0"`
    ).toEqual({
      value: 'set',
      left: 'unset',
      right: 'unset',
    });
    expect(
      entryOf(step, 'typed')?.value.value?.value,
      `writes.c ${describeAt(step, 'scanned', 'typed')}: typed->value`
    ).toBe(0);
  });

  it('sets every field memset fills, and every field of a calloc’d node', () => {
    const afterMemset = stepAt('memset');
    expect(
      statesOf(entryOf(afterMemset, 'filled')),
      `writes.c ${describeAt(afterMemset, 'memset', 'filled')}: after memset(filled, 0, sizeof *filled)`
    ).toEqual(ALL_SET);
    const afterCalloc = stepAt('calloc');
    expect(
      statesOf(entryOf(afterCalloc, 'cleared')),
      `writes.c ${describeAt(afterCalloc, 'calloc', 'cleared')}: right after calloc, whose memory is 0 by definition`
    ).toEqual(ALL_SET);
    expect(
      rawValuesOf(entryOf(afterCalloc, 'cleared')),
      `writes.c ${describeAt(afterCalloc, 'calloc', 'cleared')}: values`
    ).toEqual({
      value: 0,
      left: '0x0',
      right: '0x0',
    });
  });

  it('marks a char array never written as unset, and one written at a single byte as set', () => {
    const step = stepAt('end');
    expect(
      statesOf(entryOf(step, 'blank')),
      `writes.c ${describeAt(step, 'end', 'blank')}: malloc’d and never written`
    ).toEqual({
      text: 'unset',
      left: 'unset',
      right: 'unset',
    });
    expect(
      statesOf(entryOf(step, 'part')),
      `writes.c ${describeAt(step, 'end', 'part')}: only part->text[2] = 'x' written, so the string is set`
    ).toEqual({
      text: 'set',
      left: 'unset',
      right: 'unset',
    });
  });

  it('sets what fread writes straight into a node', () => {
    // fread of 8 bytes, with nothing buffered yet, asks fd_read for 7 of
    // them straight into bytes->head, so only the host's report sets head.
    const step = stepAt('fread');
    expect(
      statesOf(entryOf(step, 'bytes')),
      `writes.c ${describeAt(step, 'fread', 'bytes')}: after fread(bytes->head, 1, 8, stdin) of "abcdefgh"`
    ).toEqual({
      head: 'set',
      tail: 'set',
      next: 'unset',
    });
  });

  it('sets every field a struct assignment copies', () => {
    const step = stepAt('end');
    expect(
      statesOf(entryOf(step, 'copy')),
      `writes.c ${describeAt(step, 'end', 'copy')}: after *copy = *filled`
    ).toEqual(ALL_SET);
  });

  it('has unset only as true, and no unset key at all on a field that is set', () => {
    const marked = fieldsWithUnsetKey(recording.steps);
    expect(
      marked.length,
      `writes.c: fields with an unset key at any step, so the check below has something to check`
    ).toBeGreaterThan(0);
    expect(
      badUnsetKeys(recording.steps),
      'writes.c: fields whose unset key is there but isn’t true'
    ).toEqual([]);
    const step = stepAt('end');
    const copied = entryOf(step, 'copy')!;
    expect(
      Object.entries(copied.value).map(
        ([name, field]) => `${name}: ${Object.keys(field).sort().join(' ')}`
      ),
      `writes.c ${describeAt(step, 'end', 'copy')}: each set field's keys, with no unset key (not false, not undefined)`
    ).toEqual(['value: typeName value', 'left: typeName value', 'right: typeName value']);
  });

  it('gives a new entry object when a 0 is written over a 0, and keeps entries that didn’t change', () => {
    const before = stepAt('left-set');
    const after = stepAt('zero-set');
    const [was, now] = [entryOf(before, 'fresh'), entryOf(after, 'fresh')];
    expect(
      [was?.value.value?.value, now?.value.value?.value],
      `writes.c: fresh->value at ${describeAt(before, 'left-set', 'fresh')} and at ${describeAt(after, 'zero-set', 'fresh')}, 0 both times`
    ).toEqual([0, 0]);
    expect(
      was === now,
      `writes.c: fresh's entry at @left-set and @zero-set is the same object, though fresh->value went from ${stateOf(was!.value.value)} to ${stateOf(now!.value.value)}`
    ).toBe(false);

    const unchanged = stepAt('scanned');
    expect(
      entryOf(unchanged, 'fresh') === now,
      `writes.c: fresh's entry at @zero-set and at ${describeAt(unchanged, 'scanned', 'fresh')}, where nothing wrote to it in between, is the same object`
    ).toBe(true);
  });
});
