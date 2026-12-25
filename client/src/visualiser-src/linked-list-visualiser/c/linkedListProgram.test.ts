import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  describeListSteps,
  LIST_RECORDINGS,
  listOf,
  listSessionWith,
  writtenList,
} from '@/Services/compiler/__tests__/listStepsTestKit';
import { describeRun, operationOf } from '@/Services/compiler/__tests__/treeStepsTestKit';
import type { ListStep } from '@/Services/compiler/listSteps';
import type { Session, SessionSnapshot } from '@/Services/debugger/wasm/session';
import {
  appendCodeSnippet,
  deleteCodeSnippet,
  insertCodeSnippet,
  prependCodeSnippet,
  searchCodeSnippet,
} from '@/test/handWrittenList/codeSnippets';
import {
  type LinkedListOperation,
  type LinkedListProgram,
  openLinkedList,
} from './linkedListProgram';
import { linkedListSteps } from './linkedListSteps';
import linkedList from './linked_list.c?session';

// c/linkedListProgram.ts, step 5d in docs/structs-compiler.md ("Opening the
// program"): linked_list.c opened once for the app, the code each operation
// shows, and run(), which restores the empty list, prepends `values` from
// last to first and records the operation. Every run is checked against a
// session on the same linked_list.c driven directly: call('prepend') for each
// value from last to first, so the nodes' addresses (the steps' keys) are the
// same, then the operation, through linkedListSteps. Needs the instrumenter
// built first: `pnpm run instrumenter` from the repo root.

const OPERATIONS: LinkedListOperation[] = ['prepend', 'append', 'insert', 'search', 'delete'];

/** The page's code before step 5d. Append's last line gains its semicolon (special case 3). */
const PAGE_CODE: Record<LinkedListOperation, string> = {
  prepend: prependCodeSnippet,
  append: appendCodeSnippet.replace(
    '    curr->next = new_tail\n}',
    '    curr->next = new_tail;\n}'
  ),
  insert: insertCodeSnippet,
  search: searchCodeSnippet,
  delete: deleteCodeSnippet,
};

const describeCall = (operation: string, values: number[], args: number[]) =>
  `run('${operation}', [${values}]${args.map((a) => `, ${a}`).join('')})`;

/** Sessions on linked_list.c holding `values`, prepended last to first by call, and a snapshot of each. */
const built = new Map<string, Promise<{ session: Session; list: SessionSnapshot }>>();

const builtWith = (what: string, values: number[]) => {
  const key = values.join(',');
  if (!built.has(key)) {
    built.set(
      key,
      listSessionWith(what, linkedList, [...values].reverse(), { add: 'prepend' }).then(
        (session) => ({ session, list: session.snapshot() })
      )
    );
  }
  return built.get(key)!;
};

/** What a session on linked_list.c gives for the same thing: the list built, the operation, then linkedListSteps. */
const direct = async (operation: LinkedListOperation, values: number[], args: number[]) => {
  const what = `a session on linked_list.c driven directly for ${describeCall(operation, values, args)}`;
  const { session, list } = await builtWith(what, values);
  session.restore(list);
  const run = session.call(operation, ...args);
  expect(run.end, `${what}: ${operation}(${args}) (${describeRun(run)})`).toEqual({
    returned: true,
  });
  return linkedListSteps(run, operationOf(session, operation), listOf(session));
};

const describeStepsOf = (steps: ListStep[]) => describeListSteps(steps.map(writtenList));

let program: LinkedListProgram;

const expectLikeDirect = async (
  operation: LinkedListOperation,
  values: number[],
  args: number[]
) => {
  const call = describeCall(operation, values, args);
  const got = program.run(operation, values, ...args);
  const want = await direct(operation, values, args);
  expect(
    got,
    `program.${call}: the steps, node keys included, against a session on linked_list.c holding [${values}] (prepended last to first) driven directly through linkedListSteps.\nExpected (line | head | row | below | pointers):\n${describeStepsOf(want)}\nActual:\n${describeStepsOf(got)}`
  ).toEqual(want);
  return got;
};

/** The values on the row of a run's last step, left to right. */
const listAfter = (steps: ListStep[]) =>
  (steps.at(-1)?.nodes ?? [])
    .filter((node) => node.at === 'row')
    .sort((a, b) => a.place - b.place)
    .map((node) => node.value);

describe('opening linked_list.c', () => {
  beforeAll(() => {
    program = openLinkedList();
  });

  it('opens linked_list.c once for the app: openLinkedList gives the same program every time', () => {
    expect(openLinkedList(), 'openLinkedList() called again: the same program object').toBe(
      program
    );
  });

  it('compiles linked_list.c no more after the first open, however many runs', () => {
    const compile = vi.spyOn(WebAssembly, 'Module');
    openLinkedList().run('append', [1, 2], 3);
    openLinkedList().run('delete', [1, 2], 0);
    expect(
      compile,
      'new WebAssembly.Module(...) calls after linked_list.c was opened, for two more openLinkedList() and run() calls'
    ).not.toHaveBeenCalled();
  });
});

describe('program.code', () => {
  beforeAll(() => {
    program = openLinkedList();
  });

  it.each(OPERATIONS)('code(%s) is the page’s code for it, exactly', (operation) => {
    expect(
      program.code(operation),
      `program.code('${operation}'), against the page's snippet before step 5d${operation === 'append' ? ' with the semicolon after `curr->next = new_tail` added' : ''}, every character`
    ).toBe(PAGE_CODE[operation]);
  });

  it('shows append’s last line with its semicolon, and nothing else changed', () => {
    const lines = program.code('append').split('\n');
    expect(
      lines.at(-2),
      "program.code('append'): the line before the closing brace, as the page will show it from step 5d"
    ).toBe('    curr->next = new_tail;');
    expect(
      lines.length,
      "program.code('append'): how many lines, against the page's snippet before step 5d"
    ).toBe(appendCodeSnippet.split('\n').length);
  });
});

/** The page's recordings, as calls to run: every one returns, and their step counts are the page's. */
const RECORDED = LIST_RECORDINGS.map(({ name, case: { data, operation }, played }) => ({
  name,
  data,
  operation: operation.command as LinkedListOperation,
  args: operation.args,
  pageSteps: played.steps.length,
}));

/** Repeated values, and 0 and 99, on empty, one-node and longer lists, for every operation. */
const CASES: {
  values: number[];
  operation: LinkedListOperation;
  args: number[];
  after: number[];
}[] = [
  { values: [], operation: 'prepend', args: [0], after: [0] },
  { values: [], operation: 'append', args: [99], after: [99] },
  { values: [], operation: 'insert', args: [0, 0], after: [0] },
  { values: [0], operation: 'prepend', args: [0], after: [0, 0] },
  { values: [0], operation: 'append', args: [99], after: [0, 99] },
  { values: [0], operation: 'insert', args: [99, 1], after: [0, 99] },
  { values: [0], operation: 'insert', args: [99, 0], after: [99, 0] },
  { values: [0], operation: 'search', args: [0], after: [0] },
  { values: [0], operation: 'search', args: [99], after: [0] },
  { values: [99], operation: 'delete', args: [0], after: [] },
  { values: [99, 0, 99, 0, 7], operation: 'prepend', args: [99], after: [99, 99, 0, 99, 0, 7] },
  { values: [99, 0, 99, 0, 7], operation: 'append', args: [0], after: [99, 0, 99, 0, 7, 0] },
  { values: [99, 0, 99, 0, 7], operation: 'insert', args: [0, 2], after: [99, 0, 0, 99, 0, 7] },
  { values: [99, 0, 99, 0, 7], operation: 'insert', args: [99, 5], after: [99, 0, 99, 0, 7, 99] },
  { values: [99, 0, 99, 0, 7], operation: 'search', args: [0], after: [99, 0, 99, 0, 7] },
  { values: [99, 0, 99, 0, 7], operation: 'search', args: [7], after: [99, 0, 99, 0, 7] },
  { values: [99, 0, 99, 0, 7], operation: 'search', args: [42], after: [99, 0, 99, 0, 7] },
  { values: [99, 0, 99, 0, 7], operation: 'delete', args: [0], after: [0, 99, 0, 7] },
  { values: [99, 0, 99, 0, 7], operation: 'delete', args: [2], after: [99, 0, 0, 7] },
  { values: [99, 0, 99, 0, 7], operation: 'delete', args: [4], after: [99, 0, 99, 0] },
];

describe('program.run', () => {
  beforeAll(() => {
    program = openLinkedList();
  });

  it('has a recording of every operation', () => {
    expect(
      [...new Set(RECORDED.map((r) => r.operation))].sort(),
      'the page recordings used here: operations'
    ).toEqual([...OPERATIONS].sort());
  });

  it.each(RECORDED)(
    '$name: the same steps as a session driven directly, as many as the page’s',
    async ({ name, data, operation, args, pageSteps }) => {
      const steps = await expectLikeDirect(operation, data, args);
      expect(
        steps.length,
        `${name}: program.${describeCall(operation, data, args)}: how many steps, against the page's recording`
      ).toBe(pageSteps);
    }
  );

  it.each(CASES)(
    '$operation($args) on [$values]: the same steps as a session driven directly',
    async ({ values, operation, args, after }) => {
      const steps = await expectLikeDirect(operation, values, args);
      expect(
        listAfter(steps),
        `program.${describeCall(operation, values, args)}: the values on the row of its last step`
      ).toEqual(after);
    }
  );

  it('plays nothing for a search of the empty list (special case 2)', async () => {
    const steps = await expectLikeDirect('search', [], [0]);
    expect(steps, "program.run('search', [], 0): the steps").toEqual([]);
  });

  it('runs each call on its own list: earlier calls change nothing', async () => {
    const values = [10, 20, 10, 30];
    const first = program.run('delete', values, 1);
    program.run('append', values, 40);
    program.run('prepend', values, 5);
    program.run('insert', [7, 8], 9, 1);
    program.run('delete', [3], 0);
    program.run('search', [], 1);
    expect(
      program.run('delete', values, 1),
      `program.${describeCall('delete', values, [1])} after an append, a prepend, runs on other lists and on the empty list: the same steps as the first time`
    ).toEqual(first);
    await expectLikeDirect('delete', values, [1]);
    await expectLikeDirect('search', values, [30]);
    await expectLikeDirect('append', [], [1]);
  });

  it('runs on a list of 50 values', async () => {
    const values = Array.from({ length: 50 }, (_, i) => (i * 37) % 100);
    const appended = await expectLikeDirect('append', values, [99]);
    expect(
      listAfter(appended),
      `program.run('append', [${values.slice(0, 5)}, ... 50 values], 99): the row on its last step`
    ).toEqual([...values, 99]);
    await expectLikeDirect('delete', values, [49]);
    await expectLikeDirect('search', values, [values[40]]);
  }, 60_000);
});

/** 800 values, 0 to 99 as a link holds them. Recording delete(799) on them reaches the size limit (near 730 nodes). */
const LONG = Array.from({ length: 800 }, (_, i) => (i * 37) % 100);

/** isTooLong, with a message that names the call if it isn't there or throws. */
const tooLong = (operation: LinkedListOperation, values: number[], ...args: number[]) => {
  const call = `program.isTooLong('${operation}', ${values.length > 10 ? `[${values.length} values]` : `[${values}]`}${args.map((a) => `, ${a}`).join('')})`;
  if (typeof program.isTooLong !== 'function') {
    throw new Error(`${call}: openLinkedList() has no isTooLong method`);
  }
  return program.isTooLong(operation, values, ...args);
};

describe('program.isTooLong (section 16, "Very long lists")', () => {
  beforeAll(() => {
    program = openLinkedList();
  });

  it('is true for deleting the last of 800 nodes, whose recording reaches the size limit, and false for prepend on the same list', () => {
    expect(
      tooLong('delete', LONG, LONG.length - 1),
      `program.isTooLong('delete', [800 values], 799): recording it walks the whole list, past the 50 MB size limit (reached near 730 nodes)`
    ).toBe(true);
    expect(
      tooLong('prepend', LONG, 5),
      `program.isTooLong('prepend', [800 values], 5): prepend records a few steps, far below every limit`
    ).toBe(false);
  }, 30_000);

  it('is false for an operation on a normal list', () => {
    expect(tooLong('delete', [10, 20, 30], 2), "program.isTooLong('delete', [10,20,30], 2)").toBe(
      false
    );
    expect(tooLong('append', [], 1), "program.isTooLong('append', [], 1)").toBe(false);
  });

  it('throws for a crash, a fault in the C rather than a long list', () => {
    expect(typeof program.isTooLong, 'openLinkedList().isTooLong').toBe('function');
    expect(
      () => program.isTooLong('delete', [1, 2], 5),
      "program.isTooLong('delete', [1,2], 5): linked_list.c reads through NULL past the end, so it crashes"
    ).toThrow();
  });
});

/**
 * isTooLong(first), then run(then): run has to give `then`'s steps, as a
 * session driven directly does, and never the recording isTooLong kept for
 * `first` when `then` differs from it.
 */
type Call = { operation: LinkedListOperation; values: number[]; args: number[] };

const call = (operation: LinkedListOperation, values: number[], ...args: number[]): Call => ({
  operation,
  values,
  args,
});

const AFTER_IS_TOO_LONG: { name: string; first: Call; then: Call }[] = [
  {
    name: 'the same call',
    first: call('delete', [10, 20, 30, 40], 2),
    then: call('delete', [10, 20, 30, 40], 2),
  },
  {
    name: 'another operation, same values and arguments',
    first: call('search', [10, 20, 30], 2),
    then: call('delete', [10, 20, 30], 2),
  },
  {
    name: 'other values',
    first: call('search', [10, 20, 30], 20),
    then: call('search', [10, 20, 40], 20),
  },
  {
    name: 'another argument',
    first: call('search', [10, 20, 30], 20),
    then: call('search', [10, 20, 30], 30),
  },
  {
    name: 'values with the same digits, [1, 23] then [12, 3]',
    first: call('search', [1, 23], 3),
    then: call('search', [12, 3], 3),
  },
  {
    name: 'arguments with the same digits, insert(1, 12) then insert(11, 2)',
    first: call('insert', [5, 6], 1, 12),
    then: call('insert', [5, 6], 11, 2),
  },
  {
    name: 'the same values in another order',
    first: call('delete', [10, 20, 30], 0),
    then: call('delete', [30, 20, 10], 0),
  },
];

const describeIt = ({ operation, values, args }: Call) => describeCall(operation, values, args);

describe('program.run after program.isTooLong', () => {
  beforeAll(() => {
    program = openLinkedList();
  });

  it.each(AFTER_IS_TOO_LONG)(
    '$name: run gives the steps a session driven directly gives',
    async ({ first, then }) => {
      expect(
        tooLong(first.operation, first.values, ...first.args),
        `program.isTooLong for ${describeIt(first)}`
      ).toBe(false);
      const got = program.run(then.operation, then.values, ...then.args);
      const want = await direct(then.operation, then.values, then.args);
      expect(
        got,
        `program.isTooLong for ${describeIt(first)}, then program.${describeIt(then)}: the steps, node keys included, against a session driven directly. Steps from ${describeIt(first)} mean run used the recording isTooLong kept for another call.\nExpected (line | head | row | below | pointers):\n${describeStepsOf(want)}\nActual:\n${describeStepsOf(got)}`
      ).toEqual(want);
    }
  );

  it('gives the right steps after isTooLong on two calls, and after one that was too long or crashed', async () => {
    const a = call('search', [10, 20, 30], 30);
    const b = call('search', [10, 20, 30], 10);
    tooLong(a.operation, a.values, ...a.args);
    tooLong(b.operation, b.values, ...b.args);
    expect(
      program.run(a.operation, a.values, ...a.args),
      `program.isTooLong for ${describeIt(a)}, then for ${describeIt(b)}, then program.${describeIt(a)}: the steps, against a session driven directly`
    ).toEqual(await direct(a.operation, a.values, a.args));
    expect(
      () => program.isTooLong('delete', [1, 2], 5),
      "isTooLong('delete', [1,2], 5), a crash"
    ).toThrow();
    await expectLikeDirect('delete', [1, 2], [1]);
  });

  it('records once: run straight after isTooLong for the same call takes far less time than recording it', async () => {
    const values = Array.from({ length: 400 }, (_, i) => (i * 37) % 100);
    const what = `program.isTooLong('delete', [400 values], 399), then program.run with the same arguments`;
    let started = performance.now();
    expect(tooLong('delete', values, 399), `${what}: isTooLong`).toBe(false);
    const recording = performance.now() - started;
    started = performance.now();
    const steps = program.run('delete', values, 399);
    const running = performance.now() - started;
    expect(
      running,
      `${what}: run took ${Math.round(running)} ms and isTooLong ${Math.round(recording)} ms. Recording that walk takes most of isTooLong's time, so a run that records it again takes about as long`
    ).toBeLessThan(recording / 2);
    expect(steps, `${what}: the steps, against a session driven directly`).toEqual(
      await direct('delete', values, [399])
    );
  }, 30_000);
});

describe('when the browser can’t compile linked_list.c', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('throws, and the next call opens it', async () => {
    vi.resetModules();
    const fresh = await import('./linkedListProgram');
    const refused = new RangeError('The test refused to compile it.');
    const compile = vi.spyOn(WebAssembly, 'Module').mockImplementation(function refuse() {
      throw refused;
    } as unknown as typeof WebAssembly.Module);
    expect(
      () => fresh.openLinkedList(),
      'openLinkedList() while new WebAssembly.Module throws: it throws that error'
    ).toThrow(refused.message);
    const triedOnce = compile.mock.calls.length;
    expect(
      () => fresh.openLinkedList(),
      'openLinkedList() called again while it still can’t compile: it throws again'
    ).toThrow(refused.message);
    expect(
      compile.mock.calls.length,
      `new WebAssembly.Module calls: ${triedOnce} for the first openLinkedList(), then more for the second, which tries again rather than keep the failure`
    ).toBeGreaterThan(triedOnce);
    compile.mockRestore();
    const opened = fresh.openLinkedList();
    expect(
      listAfter(opened.run('append', [1, 2], 3)),
      "openLinkedList() once it can compile again, then run('append', [1, 2], 3): the row on its last step"
    ).toEqual([1, 2, 3]);
    expect(fresh.openLinkedList(), 'openLinkedList() after that: the same program').toBe(opened);
  });
});
