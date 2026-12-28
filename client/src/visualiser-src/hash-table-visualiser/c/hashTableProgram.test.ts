import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openSession } from '@/Services/debugger/wasm/session';
import { asStrategy, hashTableCode } from '@/test/hashTableCode';
import {
  C_FILE,
  callText,
  describeHashSteps,
  E,
  find,
  type HashOp,
  K,
  pictureOf,
  runOp,
  STRATEGIES,
  T,
  table,
} from '@/test/hashTables';
import { openHashTable } from './hashTableProgram';
import doubleHashing from './double_hashing.c?session';
import type { HashSlot, ProbingStrategy } from './hashTableStep';
import linearProbing from './linear_probing.c?session';
import quadraticProbing from './quadratic_probing.c?session';

// c/hashTableProgram.ts and the C of each strategy (steps 10a and 11a, sections 27 and 28 of docs/structs-compiler.md):
// the C's operations, each file opened once, and runs that start from exactly the table they are given.

const PROGRAMS: Record<ProbingStrategy, typeof linearProbing> = {
  linear: linearProbing,
  quadratic: quadraticProbing,
  double: doubleHashing,
};

const OUT_OF_PLACE = table({ 0: K(5), 1: T, 4: K(99), 7: T, 9: K(0), 10: K(5) });

describe.each(STRATEGIES)('the C file of %s probing', (strategy) => {
  const file = C_FILE[strategy];

  it('offers set, insert, search and delete on a table with an array of states', () => {
    const { visual } = openSession(PROGRAMS[strategy]);
    expect(visual.array, `${file}: its array annotation`).toEqual({
      struct: 'struct hashTable',
      data: 'keys',
      size: 'size',
      state: 'state',
    });
    expect(visual.start, `${file}: the function that makes an empty table`).toBe('create_table');
    expect(
      visual.operations.map(({ function: name, params, arguments: given }) => ({
        name,
        params,
        given: given.map((argument) => argument.name),
      })),
      `${file}: its operations, their C parameters and what the user gives`
    ).toEqual([
      { name: 'set', params: ['root', 'int', 'int', 'int'], given: ['idx', 'key', 'state'] },
      { name: 'insert', params: ['root', 'int'], given: ['key'] },
      { name: 'search', params: ['root', 'int'], given: ['key'] },
      { name: 'delete', params: ['root', 'int'], given: ['key'] },
    ]);
  });

  it('starts with 11 empty buckets', () => {
    const run = openSession(PROGRAMS[strategy]).call('search', 0);
    expect(
      { states: run.steps[0].array?.states, after: run.arrayStates, keys: run.array?.length },
      `${file}, search(0) on a new table: the states at its first step and after it, and how many keys there are`
    ).toEqual({ states: Array(11).fill(0), after: Array(11).fill(0), keys: 11 });
  });
});

it.each(['quadratic', 'double'] as const)(
  'the C file of %s probing is linear_probing.c with only its probing changed',
  (strategy) => {
    const textOf = (file: string) =>
      readFileSync(new URL(file, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
    const want = asStrategy(textOf('./linear_probing.c'), strategy);
    expect(
      want.split('\n').length - textOf('./linear_probing.c').split('\n').length,
      `test setup: how many lines ${C_FILE[strategy]} should have more than linear_probing.c, one for each operation's second hash`
    ).toBe(strategy === 'double' ? 3 : 0);
    expect(
      textOf(`./${C_FILE[strategy]}`),
      `${C_FILE[strategy]}: linear_probing.c, with the changes to its three operations that section 28 of docs/structs-compiler.md lists`
    ).toBe(want);
  }
);

describe.each(STRATEGIES)("openHashTable('%s').code", (strategy) => {
  it.each(['insert', 'search', 'delete'] as const)(
    'is what the page should show for %s',
    (operation) => {
      expect(
        openHashTable(strategy).code(operation),
        `openHashTable('${strategy}').code('${operation}'), against the C in test/hashTableCode.ts`
      ).toBe(hashTableCode(operation, strategy));
    }
  );

  it('names its own C file in an error', () => {
    expect(
      () => openHashTable(strategy).code('rehash' as 'insert'),
      `openHashTable('${strategy}').code('rehash'), which no hash table has: the file in the message`
    ).toThrow(C_FILE[strategy]);
  });
});

describe.each(STRATEGIES)("openHashTable('%s').run", (strategy) => {
  const run = (op: HashOp, slots: readonly HashSlot[]) => runOp(op, slots, strategy);
  const call = (op: HashOp, slots: readonly HashSlot[]) => callText(op, slots, strategy);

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
    const steps = run(find(50), start);
    expect(
      steps.map(({ slots }) => pictureOf(slots)),
      `${call(find(50), start)}: the table at every step, unchanged from the one given`
    ).toEqual(steps.map(() => pictureOf(start)));
    expect(steps[0], `${call(find(50), start)}: its first step`).toEqual({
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
      () => openHashTable(strategy).run('insert', slots, 3),
      `openHashTable('${strategy}').run('insert', ${length} empty slots, 3): a table has 11`
    ).toThrow(RangeError);
    expect(
      run({ kind: 'insert', key: 3 }, table()).at(-1)?.kind,
      `${strategy} insert(3) on 11 empty slots, right after refusing ${length}: its last step`
    ).toBe('place');
  });

  it('leaves the table it is given as it was', () => {
    const start = structuredClone(OUT_OF_PLACE);
    run({ kind: 'insert', key: 12 }, start);
    run({ kind: 'delete', key: 5 }, start);
    expect(start, `${strategy}: the table given to insert(12) and delete(5), after both`).toEqual(
      OUT_OF_PLACE
    );
  });

  it('gives a run the same steps whatever ran before it', () => {
    const op: HashOp = { kind: 'insert', key: 12 };
    const first = run(op, OUT_OF_PLACE);
    const before = describeHashSteps(first);
    const others: HashOp['kind'][] = ['insert', 'delete', 'search'];
    others.forEach((kind) => {
      run({ kind, key: 99 }, table({ 0: K(99), 1: K(12) }));
      run({ kind, key: 12 }, table({ 1: K(12), 2: T }));
    });
    openHashTable(strategy).run('set', table(), 4, 12, 1);
    expect(
      describeHashSteps(run(op, OUT_OF_PLACE)),
      `${call(op, OUT_OF_PLACE)} after an insert, a delete, a search and a set on other tables: the same steps as the first time`
    ).toBe(before);
    expect(
      describeHashSteps(first),
      `the steps ${call(op, OUT_OF_PLACE)} gave first, once those runs are done: unchanged`
    ).toBe(before);
  });

  it('is never too long, even past every bucket', () => {
    const tombstones = Array.from({ length: 11 }, () => T);
    expect(
      (['insert', 'search', 'delete'] as const).map((kind) =>
        openHashTable(strategy).isTooLong(kind, tombstones, 14)
      ),
      `${strategy}: isTooLong of insert, search and delete of 14 on 11 tombstones`
    ).toEqual([false, false, false]);
  });
});

describe('opening the program', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('compiles each C the first time it is asked for, and once', async () => {
    vi.resetModules();
    const { Module } = WebAssembly;
    const compile = vi.spyOn(WebAssembly, 'Module').mockImplementation(function compiled(
      bytes: BufferSource
    ) {
      return new Module(bytes);
    } as unknown as typeof WebAssembly.Module);
    const { openHashTable: open } = await import('./hashTableProgram');
    const compiled = () => compile.mock.calls.length;
    const imported = compiled();
    const first = STRATEGIES.map((strategy) => ({ program: open(strategy), compiled: compiled() }));
    const again = STRATEGIES.map((strategy) => open(strategy));
    const plain = open();
    expect(
      { imported, opened: first.map((one) => one.compiled), again: compiled() },
      `C files compiled after importing hashTableProgram.ts, after openHashTable of each of ${STRATEGIES.join(', ')} in turn, and after all of them again`
    ).toEqual({ imported: 0, opened: [1, 2, 3], again: 3 });
    expect(
      {
        programs: new Set(first.map(({ program }) => program)).size,
        same: again.map((program, i) => program === first[i].program),
        plainIsLinear: plain === first[0].program,
      },
      'how many programs the three strategies have, whether each is the same the second time, and whether openHashTable() is linear probing’s'
    ).toEqual({ programs: 3, same: [true, true, true], plainIsLinear: true });
  });
});
