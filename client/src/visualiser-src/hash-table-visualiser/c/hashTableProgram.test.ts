import { afterEach, describe, expect, it, vi } from 'vitest';
import { openSession } from '@/Services/debugger/wasm/session';
import { HASH_TABLE_CODE } from '@/test/hashTableCode';
import {
  callText,
  describeHashSteps,
  E,
  find,
  type HashOp,
  K,
  pictureOf,
  runOp,
  T,
  table,
} from '@/test/hashTables';
import { openHashTable } from './hashTableProgram';
import type { HashSlot } from './hashTableStep';
import linearProbing from './linear_probing.c?session';

// c/hashTableProgram.ts and linear_probing.c (step 10a, section 27 of docs/structs-compiler.md): the C's operations,
// opened once, and runs that start from exactly the table they are given.

const OUT_OF_PLACE = table({ 0: K(5), 1: T, 4: K(99), 7: T, 9: K(0), 10: K(5) });

describe('linear_probing.c', () => {
  it('offers set, insert, search and delete on a table with an array of states', () => {
    const { visual } = openSession(linearProbing);
    expect(visual.array, 'linear_probing.c: its array annotation').toEqual({
      struct: 'struct hashTable',
      data: 'keys',
      size: 'size',
      state: 'state',
    });
    expect(visual.start, 'linear_probing.c: the function that makes an empty table').toBe(
      'create_table'
    );
    expect(
      visual.operations.map(({ function: name, params, arguments: given }) => ({
        name,
        params,
        given: given.map((argument) => argument.name),
      })),
      'linear_probing.c: its operations, their C parameters and what the user gives'
    ).toEqual([
      { name: 'set', params: ['root', 'int', 'int', 'int'], given: ['idx', 'key', 'state'] },
      { name: 'insert', params: ['root', 'int'], given: ['key'] },
      { name: 'search', params: ['root', 'int'], given: ['key'] },
      { name: 'delete', params: ['root', 'int'], given: ['key'] },
    ]);
  });

  it('starts with 11 empty buckets', () => {
    const run = openSession(linearProbing).call('search', 0);
    expect(
      { states: run.steps[0].array?.states, after: run.arrayStates, keys: run.array?.length },
      'search(0) on a new table: the states at its first step and after it, and how many keys there are'
    ).toEqual({ states: Array(11).fill(0), after: Array(11).fill(0), keys: 11 });
  });
});

describe('openHashTable().code', () => {
  it.each(['insert', 'search', 'delete'] as const)(
    'is what the page has always shown for %s',
    (operation) => {
      expect(
        openHashTable().code(operation),
        `openHashTable().code('${operation}'), against the C in test/hashTableCode.ts`
      ).toBe(HASH_TABLE_CODE[operation]);
    }
  );
});

describe('openHashTable().run', () => {
  it.each([
    { what: 'an empty table', start: table() },
    { what: 'tombstones, keys out of place and one key twice', start: OUT_OF_PLACE },
    { what: 'a tombstone in every bucket', start: Array.from({ length: 11 }, () => T) },
    { what: '99 in every bucket', start: Array.from({ length: 11 }, () => K(99)) },
    {
      what: 'one of each kind in the first and last buckets',
      start: table({ 0: K(0), 1: T, 9: T, 10: K(10) }),
    },
  ])('starts from the table as given: $what', ({ start }) => {
    const steps = runOp(find(50), start);
    expect(
      steps.map(({ slots }) => pictureOf(slots)),
      `${callText(find(50), start)}: the table at every step, unchanged from the one given`
    ).toEqual(steps.map(() => pictureOf(start)));
    expect(steps[0], `${callText(find(50), start)}: its first step`).toEqual({
      line: 2,
      kind: 'computeHash',
      key: 50,
      capacity: 11,
      index: 6,
      slots: start,
    });
  });

  it.each([0, 1, 10, 12, 22])('refuses a table of %i slots', (length) => {
    const slots: HashSlot[] = Array.from({ length }, () => E);
    expect(
      () => openHashTable().run('insert', slots, 3),
      `openHashTable().run('insert', ${length} empty slots, 3): a table has 11`
    ).toThrow(RangeError);
    expect(
      runOp({ kind: 'insert', key: 3 }, table()).at(-1)?.kind,
      `insert(3) on 11 empty slots, right after refusing ${length}: its last step`
    ).toBe('place');
  });

  it('leaves the table it is given as it was', () => {
    const start = structuredClone(OUT_OF_PLACE);
    runOp({ kind: 'insert', key: 12 }, start);
    runOp({ kind: 'delete', key: 5 }, start);
    expect(start, 'the table given to insert(12) and delete(5), after both').toEqual(OUT_OF_PLACE);
  });

  it('gives a run the same steps whatever ran before it', () => {
    const op: HashOp = { kind: 'insert', key: 12 };
    const first = runOp(op, OUT_OF_PLACE);
    const before = describeHashSteps(first);
    const others: HashOp['kind'][] = ['insert', 'delete', 'search'];
    others.forEach((kind) => {
      runOp({ kind, key: 99 }, table({ 0: K(99), 1: K(12) }));
      runOp({ kind, key: 12 }, table({ 1: K(12), 2: T }));
    });
    openHashTable().run('set', table(), 4, 12, 1);
    expect(
      describeHashSteps(runOp(op, OUT_OF_PLACE)),
      `${callText(op, OUT_OF_PLACE)} after an insert, a delete, a search and a set on other tables: the same steps as the first time`
    ).toBe(before);
    expect(
      describeHashSteps(first),
      `the steps ${callText(op, OUT_OF_PLACE)} gave first, once those runs are done: unchanged`
    ).toBe(before);
  });

  it('is never too long, even past every bucket', () => {
    const tombstones = Array.from({ length: 11 }, () => T);
    expect(
      (['insert', 'search', 'delete'] as const).map((kind) =>
        openHashTable().isTooLong(kind, tombstones, 14)
      ),
      'isTooLong of insert, search and delete of 14 on 11 tombstones'
    ).toEqual([false, false, false]);
  });
});

describe('opening the program', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('compiles the C the first time it is asked for, and once', async () => {
    vi.resetModules();
    const { Module } = WebAssembly;
    const compile = vi.spyOn(WebAssembly, 'Module').mockImplementation(function compiled(
      bytes: BufferSource
    ) {
      return new Module(bytes);
    } as unknown as typeof WebAssembly.Module);
    const { openHashTable: open } = await import('./hashTableProgram');
    const imported = compile.mock.calls.length;
    const first = open();
    const opened = compile.mock.calls.length;
    const again = open();
    expect(
      { imported, opened, again: compile.mock.calls.length, same: first === again },
      'C files compiled after importing hashTableProgram.ts, after openHashTable() and after a second one, and whether both gave the same program'
    ).toEqual({ imported: 0, opened: 1, again: 1, same: true });
  });
});
