import { beforeAll, describe, expect, it } from 'vitest';
import { compileSession } from './instrumenter';
import type { Step } from './recording';
import { NULL_DEREFERENCE_MESSAGE } from './run';
import { openSession, type OperationRun, type Session } from './session';
import { CLANG_TIMEOUT, fixture } from './__tests__/recordingTestKit';

// openSession with a `start` function and operations that take the root as a
// `root` argument: "`linked_list.c`, and a session with a list (step 5b)" in
// docs/structs-compiler.md. Needs the instrumenter built first:
// `pnpm run instrumenter` from the repo root.

/**
 * fixtures/session_list.c: `start(new_list)` mallocs a `struct list` with
 * head NULL. The list comes first in push_front(list, value), in the middle of
 * insert_at(index, list, value) and last in push_back(value, list),
 * contains(value, list) (returns 0 or 1) and first(list) (returns the head
 * node). mess(how, list) puts a new node 99 at the head, frees the old head,
 * then dereferences NULL (how 0), loops forever (how 1) or returns.
 * new_node prints "+value".
 */
const LIST_C = fixture('session_list.c');

let listWasm: Uint8Array<ArrayBuffer>;

const describeRun = (run: OperationRun) =>
  `${run.steps.map((s) => `${s.function}:${s.line}@${s.depth}`).join(' ') || 'no steps'} → ${JSON.stringify(run.end)}`;

/** The list's values, walked from the `struct list` at `root` through a step's heap. */
const valuesOn = (step: Step | undefined, root: string | null, what: string): number[] => {
  const heap = step?.heap ?? {};
  const list = root === null ? undefined : heap[root];
  if (!list) {
    throw new Error(
      `${what}: the root ${root} isn't on the step's heap (keys: ${Object.keys(heap).join(', ') || 'none'})`
    );
  }
  const values: number[] = [];
  let key = list.value.head?.value as string;
  while (key !== '0x0') {
    const node = heap[key];
    if (!node || values.length > 100) {
      throw new Error(
        `${what}: following head and next from ${root}, ${key} isn't a node on the heap`
      );
    }
    values.push(node.value.value.value as number);
    key = node.value.next.value as string;
  }
  return values;
};

/** The list now, read from the first step of contains(-1), which reaches every node. */
const contentsOf = (session: Session, what: string) => {
  const run = session.call('contains', -1);
  expect(run.end, `${what}: contains(-1), called to read the list (${describeRun(run)})`).toEqual({
    returned: true,
  });
  return valuesOn(run.steps[0], session.root(), what);
};

/** A session on session_list.c with `values` pushed to the back, each checked. */
const sessionWith = async (values: number[], limits?: Parameters<typeof openSession>[1]) => {
  const session = await openSession(listWasm, limits);
  values.forEach((value) => {
    const run = session.call('push_back', value);
    expect(run.end, `session_list.c: push_back(${value}) while building [${values}]`).toEqual({
      returned: true,
    });
  });
  return session;
};

/** What a later user of the session sees: the root, then contains(20), push_back(60) and contains(60). */
const afterwards = (session: Session) => ({
  root: session.root(),
  contains20: session.call('contains', 20),
  pushBack60: session.call('push_back', 60),
  contains60: session.call('contains', 60),
});

let reference: ReturnType<typeof afterwards>;

const expectSameAsReference = (actual: ReturnType<typeof afterwards>, what: string) => {
  expect(actual.root, `${what}: root(), against a session that only built [10, 20, 30]`).toBe(
    reference.root
  );
  expect(
    actual.contains20,
    `${what}, then contains(20): the same recording, addresses included, as on a session that only built [10, 20, 30] (${describeRun(actual.contains20)})`
  ).toEqual(reference.contains20);
  expect(actual.pushBack60, `${what}, then push_back(60): the same recording`).toEqual(
    reference.pushBack60
  );
  expect(actual.contains60, `${what}, then contains(60): the same recording`).toEqual(
    reference.contains60
  );
};

beforeAll(async () => {
  const compiled = await compileSession('session_list.c', LIST_C);
  if (!compiled.ok)
    throw new Error(`session_list.c didn't compile with compileSession: ${compiled.errors}`);
  listWasm = compiled.wasm;
  reference = afterwards(await sessionWith([10, 20, 30]));
}, CLANG_TIMEOUT);

describe('openSession with start: the root', () => {
  it('reads list, start and rootAt from the section', async () => {
    const { visual } = await openSession(listWasm);
    expect(
      visual.list,
      'session_list.c, whose only pointer to a node is `struct node *`: visual.list, with the names of a pointer to the list’s struct'
    ).toEqual({
      struct: 'struct node',
      value: 'value',
      next: 'next',
      pointers: ['struct node *'],
    });
    expect(visual.start, 'session_list.c: visual.start').toBe('new_list');
    expect(
      visual.operations.map(
        (op) => `${op.function} rootAt ${op.rootAt} (${op.arguments.map((a) => a.name)})`
      ),
      'session_list.c: each operation’s rootAt and arguments, without the root'
    ).toEqual([
      'push_front rootAt 0 (value)',
      'insert_at rootAt 1 (index,value)',
      'push_back rootAt 1 (value)',
      'contains rootAt 1 (value)',
      'first rootAt 0 ()',
      'mess rootAt 1 (how)',
    ]);
  });

  it('starts at the struct list new_list returns, with head NULL, on every step’s heap', async () => {
    const session = await openSession(listWasm);
    const root = session.root();
    expect(root, 'session_list.c, a new session: root(), the struct list new_list mallocs').toMatch(
      /^0x[0-9a-f]+$/
    );
    const run = session.call('contains', 5);
    expect(run.end, `contains(5) on the empty list (${describeRun(run)})`).toEqual({
      returned: true,
    });
    expect(run.steps.length, 'contains(5) on the empty list: steps recorded').toBeGreaterThan(0);
    run.steps.forEach((step, i) => {
      const entry = step.heap[root!];
      expect(
        entry && { typeName: entry.typeName, head: entry.value.head?.value },
        `contains(5) on the empty list, step ${i + 1} ${step.function}:${step.line}: the heap entry at root() ${root}`
      ).toEqual({ typeName: 'struct list', head: '0x0' });
    });
    expect(
      run.steps[0].variables.list?.value,
      'contains(5) on the empty list: the list parameter on its first step, root()'
    ).toBe(root);
    expect(run.root, 'contains(5) on the empty list: run.root').toBe(root);
  });

  it('keeps the same root as the list fills, with head the first node', async () => {
    const session = await openSession(listWasm);
    const root = session.root();
    [30, 20, 10].forEach((value) => {
      const run = session.call('push_front', value);
      expect(run.end, `push_front(${value}) (${describeRun(run)})`).toEqual({ returned: true });
      expect(run.root, `push_front(${value}), which returns void: run.root, unchanged`).toBe(root);
    });
    expect(session.root(), 'after push_front 30, 20, 10: root(), unchanged').toBe(root);
    const run = session.call('contains', 99);
    run.steps.forEach((step, i) =>
      expect(
        valuesOn(step, root, `contains(99) on [10, 20, 30], step ${i + 1}`),
        `contains(99) on [10, 20, 30], step ${i + 1} ${step.function}:${step.line}: the list walked from root() through the heap`
      ).toEqual([10, 20, 30])
    );
    const head = run.steps[0].heap[root!].value.head.value as string;
    expect(
      run.steps[0].heap[head]?.value.value.value,
      'contains(99) on [10, 20, 30]: the node the struct list’s head points to'
    ).toBe(10);
  });
});

describe('openSession with start: where the root goes', () => {
  it.each([
    { where: 'first', fn: 'push_front', args: [5], params: { value: 5 }, after: [5, 10, 20, 30] },
    {
      where: 'in the middle',
      fn: 'insert_at',
      args: [2, 25],
      params: { index: 2, value: 25 },
      after: [10, 20, 25, 30],
    },
    { where: 'last', fn: 'push_back', args: [40], params: { value: 40 }, after: [10, 20, 30, 40] },
  ])('passes the root $where to $fn', async ({ fn, args, params, after }) => {
    const session = await sessionWith([10, 20, 30]);
    const root = session.root();
    const call = `${fn}(${args.join(', ')})`;
    const run = session.call(fn, ...args);
    expect(run.end, `${call} on [10, 20, 30] (${describeRun(run)})`).toEqual({ returned: true });
    const first = run.steps[0];
    expect(
      Object.fromEntries(
        ['list', ...Object.keys(params)].map((name) => [name, first?.variables[name]?.value])
      ),
      `${call} on [10, 20, 30]: its parameters on its first step, the list being root()`
    ).toEqual({ list: root, ...params });
    expect(contentsOf(session, `after ${call}`), `${call} on [10, 20, 30]: the list after`).toEqual(
      after
    );
  });
});

describe('openSession with start: what an operation returns', () => {
  it.each([
    { fn: 'contains', args: [20], returns: '1' },
    { fn: 'contains', args: [99], returns: '0' },
    { fn: 'first', args: [], returns: 'the head node' },
  ])('keeps the root when $fn($args) returns $returns', async ({ fn, args }) => {
    const session = await sessionWith([10, 20, 30]);
    const root = session.root();
    const call = `${fn}(${args.join(', ')}) on [10, 20, 30]`;
    const run = session.call(fn, ...args);
    expect(run.end, `${call} (${describeRun(run)})`).toEqual({ returned: true });
    expect(run.root, `${call}: run.root, the struct list, not what it returns`).toBe(root);
    expect(session.root(), `after ${call}: root()`).toBe(root);
    expect(session.apply(fn, ...args), `apply of ${call}`).toEqual({ returned: true });
    expect(session.root(), `after apply of ${call}: root()`).toBe(root);
    expectSameAsReference(afterwards(session), `${call}, called and applied`);
  });
});

describe('openSession without start: a root argument', () => {
  const NO_START = `#include <stdlib.h>
//@structs list(struct node, value: value, next: next)
//@structs op(prepend, "Prepend", value: int, head: root)
struct node { int value; struct node *next; };
struct node *prepend(int value, struct node *head) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->next = head;
    return n;
}
`;

  it(
    'starts empty, and takes the new root each operation returns, as today',
    async () => {
      const compiled = await compileSession('no_start.c', NO_START);
      if (!compiled.ok) throw new Error(compiled.errors);
      const session = await openSession(compiled.wasm);
      expect(session.root(), 'no_start.c, no start annotation, a new session: root()').toBeNull();
      const first = session.call('prepend', 1);
      expect(
        first.steps[0]?.variables.head?.value,
        'prepend(1) on the empty list: head, the root, passed second as rootAt 1 says'
      ).toBe('0x0');
      const key1 = Object.keys(first.steps.at(-1)?.heap ?? {})[0];
      expect(first.root, `prepend(1): run.root, the node it returns (${describeRun(first)})`).toBe(
        key1
      );
      const second = session.call('prepend', 2);
      expect(
        second.steps[0]?.variables.head?.value,
        'prepend(2) after prepend(1): head, node 1'
      ).toBe(key1);
      expect(session.root(), 'after prepend(2): root(), the new node 2').toBe(
        Object.entries(second.steps.at(-1)?.heap ?? {}).find(
          ([, entry]) => entry.value.value.value === 2
        )?.[0]
      );
    },
    CLANG_TIMEOUT
  );
});

describe('openSession with start: snapshots', () => {
  it('restores a new session’s snapshot as the empty list, at the same address', async () => {
    const session = await openSession(listWasm);
    const root = session.root();
    const empty = session.snapshot();
    session.call('push_back', 1);
    session.call('push_front', 2);
    session.restore(empty);
    expect(session.root(), 'a new session’s snapshot, two pushes, restore: root()').toBe(root);
    expect(contentsOf(session, 'after restoring the empty snapshot'), 'the list').toEqual([]);
    const fresh = await openSession(listWasm);
    expect(
      session.call('push_back', 7),
      'push_back(7) after restoring the empty snapshot, against a new session’s, addresses included'
    ).toEqual(fresh.call('push_back', 7));
  });

  it('restores a snapshot any number of times, unchanged by later calls', async () => {
    const session = await sessionWith([10, 20, 30]);
    const snapshot = session.snapshot();
    const first = session.call('insert_at', 1, 15);
    session.call('push_front', 1);
    session.call('mess', 2);
    session.restore(snapshot);
    expect(session.call('insert_at', 1, 15), 'after the first restore: insert_at(1, 15)').toEqual(
      first
    );
    session.call('mess', 2);
    session.restore(snapshot);
    expectSameAsReference(afterwards(session), 'the [10, 20, 30] snapshot restored a second time');
  });
});

describe('openSession with start: a call that does not return changes nothing', () => {
  const STOPS = [
    { stop: 'a NULL dereference', limits: {}, how: 0, end: { crashed: NULL_DEREFERENCE_MESSAGE } },
    {
      stop: 'the statement limit',
      limits: { statementLimit: 300 },
      how: 1,
      end: { stepLimit: 300 },
    },
  ];
  it.each((['call', 'apply'] as const).flatMap((way) => STOPS.map((stop) => ({ way, ...stop }))))(
    'puts back the list after $stop, by $way',
    async ({ way, stop, limits, how, end }) => {
      const what = `session_list.c with ${JSON.stringify(limits)}, [10, 20, 30], ${way}('mess', ${how}) stopped by ${stop} after replacing the head and freeing node 10`;
      const session = await sessionWith([10, 20, 30], limits);
      const root = session.root();
      const ended = way === 'call' ? session.call('mess', how).end : session.apply('mess', how);
      expect(ended, `${what}: how it ended`).toEqual(end);
      expect(session.root(), `${what}: root()`).toBe(root);
      expectSameAsReference(afterwards(session), what);
    }
  );
});

describe('openSession with start: apply', () => {
  it('leaves the list, addresses and later recordings as call does', async () => {
    const session = await openSession(listWasm);
    [
      ['push_front', 10],
      ['insert_at', 1, 20],
      ['insert_at', 9, 30],
      ['contains', 20],
    ].forEach(([fn, ...args]) => {
      expect(
        session.apply(fn as string, ...(args as number[])),
        `session_list.c: apply('${fn}', ${args}) while building [10, 20, 30]`
      ).toEqual({ returned: true });
    });
    expectSameAsReference(
      afterwards(session),
      'built by apply: push_front(10), insert_at(1, 20), insert_at(9, 30), contains(20), mallocing in the same order as the reference'
    );
  });
});
