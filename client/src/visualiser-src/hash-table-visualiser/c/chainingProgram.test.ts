import { afterEach, describe, expect, it, vi } from 'vitest';
import { openSession } from '@/Services/debugger/wasm/session';
import {
  chainCallText,
  chains,
  describeChainSteps,
  pictureOfChains,
  runChainOp,
} from '@/test/chainedTables';
import { chainAnswer } from '@/test/chainModel';
import { del, find, type HashOp, ins } from '@/test/hashTables';
import { openChainedTable } from './chainingProgram';
import separateChaining from './separate_chaining.c?session';

// c/chainingProgram.ts and separate_chaining.c (11b in section 28 of docs/structs-compiler.md): the C's operations, the
// file opened once and on its own, and runs that start from exactly the table they are given.

const FILE = 'separate_chaining.c';
/** Keys of other buckets, and one key three times: no operations could make it. */
const OUT_OF_PLACE = chains({ 0: [5, 99], 1: [3, 12, 12], 5: [12], 10: [0] });

describe(FILE, () => {
  it('offers push, insert, search and delete on a table whose nodes are a list’s', () => {
    const { visual } = openSession(separateChaining);
    expect(visual.list, `${FILE}: its list annotation`).toMatchObject({
      struct: 'struct node',
      value: 'key',
      next: 'next',
    });
    expect(visual.start, `${FILE}: the function that makes an empty table`).toBe('create_table');
    expect(
      visual.operations.map(({ function: name, params, arguments: given }) => ({
        name,
        params,
        given: given.map((argument) => argument.name),
      })),
      `${FILE}: its operations, their C parameters and what the user gives`
    ).toEqual([
      { name: 'push', params: ['root', 'int', 'int'], given: ['idx', 'key'] },
      { name: 'insert', params: ['root', 'int'], given: ['key'] },
      { name: 'search', params: ['root', 'int'], given: ['key'] },
      { name: 'delete', params: ['root', 'int'], given: ['key'] },
    ]);
  });

  it('is named in an error about it', () => {
    expect(
      () => openChainedTable().code('rehash' as 'insert'),
      `openChainedTable().code('rehash'), which it doesn't have: the file in the message`
    ).toThrow(FILE);
  });
});

describe('openChainedTable().run', () => {
  it.each([
    { what: 'an empty table', start: chains() },
    { what: 'keys out of their bucket and one key three times', start: OUT_OF_PLACE },
    {
      what: 'chains not in key order',
      start: chains({ 0: [22, 0, 11], 10: [98, 10, 54] }),
    },
    {
      what: 'ten keys in every bucket',
      start: Array.from({ length: 11 }, (_, b) =>
        Array.from({ length: 10 }, (__, i) => 11 * i + b)
      ),
    },
  ])('starts from the table as given: $what', ({ start }) => {
    const call = chainCallText(find(50), start);
    const steps = runChainOp(find(50), start);
    expect(
      steps.map((step) => pictureOfChains(step.chains)),
      `${call}: the table at every step, unchanged from the one given`
    ).toEqual(steps.map(() => pictureOfChains(start)));
    expect(steps[0], `${call}: its first step`).toEqual({
      line: 2,
      kind: 'computeHash',
      key: 50,
      capacity: 11,
      index: 6,
      chains: start,
    });
  });

  it.each([0, 1, 10, 12, 22])('refuses a table of %i chains, and runs the next', (length) => {
    const start = Array.from({ length }, () => [1]);
    expect(
      () => openChainedTable().run('insert', start, 3),
      `openChainedTable().run('insert', ${length} chains, 3): a table has 11`
    ).toThrow(RangeError);
    expect(
      runChainOp(ins(3), chains()).at(-1)?.kind,
      `insert(3) on 11 empty chains, right after refusing ${length}: its last step`
    ).toBe('append');
  });

  it('leaves the table it is given as it was, and gives steps that share nothing with it', () => {
    const start = structuredClone(OUT_OF_PLACE);
    const steps = [...runChainOp(ins(23), start), ...runChainOp(del(12), start)];
    expect(start, 'the table given to insert(23) and delete(12), after both').toEqual(OUT_OF_PLACE);
    const before = describeChainSteps(steps);
    start[1].push(77);
    expect(describeChainSteps(steps), 'their steps, once 77 is pushed onto that table').toBe(
      before
    );
  });

  it('gives a run the same steps whatever ran before it', () => {
    const op: HashOp = del(12);
    const first = runChainOp(op, OUT_OF_PLACE);
    const before = describeChainSteps(first);
    [ins(99), del(12), find(23)].forEach((other) => {
      runChainOp(other, chains({ 0: [99], 1: [12, 1, 34] }));
      runChainOp(other, chains());
    });
    openChainedTable().run('push', chains(), 4, 12);
    const call = chainCallText(op, OUT_OF_PLACE);
    expect(
      describeChainSteps(runChainOp(op, OUT_OF_PLACE)),
      `${call}, after runs on other tables: the same steps as the first time`
    ).toBe(before);
    expect(describeChainSteps(first), `the steps ${call} gave first: unchanged`).toBe(before);
  });

  it('is never too long, even past the longest chain there is', () => {
    const longest = chains({ 1: Array.from({ length: 9 }, (_, i) => 11 * i + 1) });
    expect(
      [ins(12), find(12), del(12), ins(89), del(89), find(2)].map(({ kind, key }) =>
        openChainedTable().isTooLong(kind, longest, key)
      ),
      `isTooLong on chains ${pictureOfChains(longest)}`
    ).toEqual(Array(6).fill(false));
    const op = ins(1);
    const tenth = chains({ 1: longest[1].slice(1) });
    openChainedTable().isTooLong(op.kind, tenth, op.key);
    expect(
      runChainOp(op, tenth).length,
      `${chainCallText(op, tenth)}, run after isTooLong looked at it: how many steps`
    ).toBe(chainAnswer(tenth, op).steps.length);
  });
});

describe('opening the program', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('compiles its C the first time it is asked for, once, and none of the other strategies’', async () => {
    vi.resetModules();
    const { Module } = WebAssembly;
    const compile = vi.spyOn(WebAssembly, 'Module').mockImplementation(function compiled(
      bytes: BufferSource
    ) {
      return new Module(bytes);
    } as unknown as typeof WebAssembly.Module);
    const { openChainedTable: open } = await import('./chainingProgram');
    const { openHashTable } = await import('./hashTableProgram');
    const compiled = () => compile.mock.calls.length;
    const imported = compiled();
    const first = open();
    const opened = compiled();
    const again = open();
    const reopened = compiled();
    const linear = openHashTable();
    expect(
      { imported, opened, reopened, withLinear: compiled() },
      'C files compiled after importing the programs, after openChainedTable(), after it again, and after openHashTable()'
    ).toEqual({ imported: 0, opened: 1, reopened: 1, withLinear: 2 });
    expect(
      { same: again === first, linearToo: (linear as unknown) === first },
      'whether openChainedTable() is the same program each time, and whether openHashTable() is that one too'
    ).toEqual({ same: true, linearToo: false });
  });
});
