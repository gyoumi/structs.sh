import { beforeAll, describe, expect, it } from 'vitest';
import { compileSession } from './instrumenter';
import { STATEMENT_LIMIT } from './recording';
import { NULL_DEREFERENCE_MESSAGE } from './run';
import { openSession, type OperationRun, type Session } from './session';
import { CLANG_TIMEOUT, fixture } from './__tests__/recordingTestKit';

// Session.apply, step 3 in docs/structs-compiler.md ("The BST page on bst.c"):
// runs one operation like `call`, but records nothing. The tree, the
// addresses and what a later `call` records are the same as after `call`. The
// same limits and errors apply, except the recording's size, and an operation
// that doesn't return changes nothing. Needs the instrumenter built first:
// `pnpm run instrumenter` from the repo root.

/**
 * fixtures/session_tree.c, as in session.test.ts: create_node prints "+value"
 * on line 22, show prints "value " on line 40, and mess(depth, how) changes
 * the tree 20 calls deep and then dereferences NULL (how 0), loops on one line,
 * `while (1) node->value++;` (how 1), or loops over two lines (how 2).
 */
const TREE_C = fixture('session_tree.c');

let treeWasm: Uint8Array<ArrayBuffer>;

type Limits = Parameters<typeof openSession>[1];

const describeRun = (run: OperationRun) =>
  `${run.steps.map((s) => `${s.function}:${s.line}@${s.depth}`).join(' ') || 'no steps'} → ${JSON.stringify(run.end)}`;

/** A session on session_tree.c with `values` inserted by `call`, each checked. */
const calledWith = async (values: number[], limits?: Limits) => {
  const session = await openSession(treeWasm, limits);
  values.forEach((value) => {
    const run = session.call('insert', value);
    expect(run.end, `call('insert', ${value}) while building [${values}]`).toEqual({
      returned: true,
    });
  });
  return session;
};

/** A session on session_tree.c with `values` inserted by `apply`, each checked. */
const appliedWith = async (values: number[], limits?: Limits) => {
  const session = await openSession(treeWasm, limits);
  values.forEach((value) => {
    const end = session.apply('insert', value);
    expect(
      end,
      `session_tree.c, limits ${JSON.stringify(limits ?? 'default')}: apply('insert', ${value}) while building [${values}]: what apply returns`
    ).toEqual({ returned: true });
  });
  return session;
};

/** What a later user of the session sees: its root, then show, insert(60) and show recorded. */
const afterwards = (session: Session) => ({
  root: session.root(),
  show: session.call('show'),
  insert60: session.call('insert', 60),
  showAgain: session.call('show'),
});

/** afterwards() on a session that only ever built [50, 30, 70] with `call`. */
let reference: ReturnType<typeof afterwards>;

const expectSameAsReference = (actual: ReturnType<typeof afterwards>, what: string) => {
  expect(actual.root, `${what}: root(), against a session that built [50, 30, 70] with call`).toBe(
    reference.root
  );
  expect(
    actual.show,
    `${what}, then call('show'): the same recording, outputBeforeFirstStep and addresses included, as on a session that built [50, 30, 70] with call (${describeRun(actual.show)})`
  ).toEqual(reference.show);
  expect(
    actual.insert60,
    `${what}, then call('insert', 60): the same recording as on that session, addresses included`
  ).toEqual(reference.insert60);
  expect(
    actual.showAgain,
    `${what}, then call('show') after insert(60): the same recording as on that session`
  ).toEqual(reference.showAgain);
};

beforeAll(async () => {
  const compiled = await compileSession('session_tree.c', TREE_C);
  if (!compiled.ok) throw new Error(`session_tree.c didn't compile: ${compiled.errors}`);
  treeWasm = compiled.wasm;
  reference = afterwards(await calledWith([50, 30, 70]));
}, CLANG_TIMEOUT);

describe('Session.apply: the same tree as call', () => {
  it('builds the same tree, root and addresses as call, and later calls record the same', async () => {
    const applied = afterwards(await appliedWith([50, 30, 70]));
    expect(
      applied.root,
      "[50, 30, 70] built with apply('insert', ...): root(), a node"
    ).not.toBeNull();
    expectSameAsReference(applied, "[50, 30, 70] built with apply('insert', ...)");
  });

  it('returns the OperationEnd itself, synchronously, for an operation with and without a new root', async () => {
    const session = await appliedWith([50, 30]);
    const inserted = session.apply('insert', 20);
    expect(
      inserted instanceof Promise,
      "apply('insert', 20) on [50, 30]: returns the end itself, not a promise"
    ).toBe(false);
    expect(inserted, "apply('insert', 20) on [50, 30]: what it returns").toEqual({
      returned: true,
    });
    const root = session.root();
    expect(session.apply('show'), "apply('show') on [50, 30, 20]: what it returns").toEqual({
      returned: true,
    });
    expect(session.root(), "apply('show'), which returns void: root() unchanged").toBe(root);
  });

  it('keeps the root an operation returns, down to an empty tree, as call does', async () => {
    const applied = await appliedWith([50, 70]);
    const called = await calledWith([50, 70]);
    ['first', 'second'].forEach((which) => {
      applied.apply('remove_min');
      called.call('remove_min');
      expect(
        applied.root(),
        `[50, 70], the ${which} remove_min: root() after apply, against after call`
      ).toBe(called.root());
    });
    expect(
      applied.root(),
      '[50, 70] after two remove_min with apply: root() of the empty tree'
    ).toBe(null);
    expect(
      applied.call('insert', 40),
      "the tree emptied with apply, then call('insert', 40): as on the one emptied with call, addresses included"
    ).toEqual(called.call('insert', 40));
  });

  it('leaves no trace in the next recording: no output carried over, steps as after call', async () => {
    const session = await appliedWith([50, 30, 70]);
    expect(
      session.apply('show'),
      'apply(\'show\') on [50, 30, 70], which prints "30 50 70 "'
    ).toEqual({ returned: true });
    expect(session.apply('insert', 60), 'apply(\'insert\', 60), which prints "+60"').toEqual({
      returned: true,
    });
    const shown = session.call('show');
    expect(
      shown.outputBeforeFirstStep,
      "[50, 30, 70] built with apply, then apply('show') and apply('insert', 60), both printing, then call('show'): outputBeforeFirstStep"
    ).toBe('');
    expect(
      shown,
      "after apply('show') and apply('insert', 60): call('show'), against show after call('insert', 60) on a session built with call"
    ).toEqual(reference.showAgain);
  });

  it('throws the same errors as call for an unknown operation or the wrong number of arguments, running nothing', async () => {
    const session = await appliedWith([50, 30, 70]);
    const attempts: [string, number[]][] = [
      ['nope', []],
      ['create_node', [5]],
      ['insert', []],
      ['insert', [1, 2]],
      ['show', [1]],
      ['mess', [1]],
    ];
    attempts.forEach(([fn, args]) => {
      const call = `('${fn}'${args.map((a) => `, ${a}`).join('')})`;
      let callError: unknown = null;
      try {
        session.call(fn, ...args);
      } catch (error) {
        callError = error;
      }
      expect(callError, `session_tree.c: call${call} throws`).toBeInstanceOf(Error);
      expect(
        () => session.apply(fn, ...args),
        `session_tree.c: apply${call} throws what call${call} throws`
      ).toThrow((callError as Error).message);
    });
    expectSameAsReference(
      afterwards(session),
      `[50, 30, 70] built with apply, after ${attempts.length} calls and applies that threw`
    );
  });
});

describe('Session.apply: an operation that does not return', () => {
  it.each([
    { stop: 'a NULL dereference', limits: {}, depth: 20, how: 0 },
    { stop: 'the statement limit', limits: { statementLimit: 500 }, depth: 20, how: 1 },
    {
      stop: 'the time limit',
      limits: { statementLimit: 1_000_000_000, timeLimitMs: 300 },
      depth: 20,
      how: 1,
    },
    { stop: 'the default statement limit, in a loop on one line', limits: {}, depth: 0, how: 1 },
    {
      stop: 'the time limit, in a loop on one line',
      limits: { statementLimit: 1_000_000_000, timeLimitMs: 300 },
      depth: 0,
      how: 1,
    },
  ])('ends as call does after $stop, and changes nothing', async ({ stop, limits, depth, how }) => {
    const what = `session_tree.c with ${JSON.stringify(limits)}, [50, 30, 70], mess(${depth}, ${how}) stopped by ${stop}`;
    const called = (await calledWith([50, 30, 70], limits)).call('mess', depth, how);
    const session = await appliedWith([50, 30, 70], limits);
    const end = session.apply('mess', depth, how);
    expect(end, `${what}: apply's end, against call's (${describeRun(called)})`).toEqual(
      called.end
    );
    expect(
      Object.keys(end),
      `${what}: how it ended (crashed, stepLimit or timeLimit, not returned)`
    ).not.toEqual(['returned']);
    expectSameAsReference(afterwards(session), `${what} with apply`);
  });

  it('ends a NULL dereference with the debugger’s message', async () => {
    const session = await appliedWith([50, 30, 70]);
    expect(
      session.apply('mess', 0, 0),
      'session_tree.c, [50, 30, 70]: apply(mess, 0, 0), which writes through NULL on line 63'
    ).toEqual({ crashed: NULL_DEREFERENCE_MESSAGE });
  });

  it('stops a loop on one line at the default statement limit', async () => {
    const session = await appliedWith([50, 30, 70]);
    expect(
      session.apply('mess', 0, 1),
      'session_tree.c, default limits: apply(mess, 0, 1), `while (1) node->value++;` on line 67'
    ).toEqual({ stepLimit: STATEMENT_LIMIT });
  });
});

describe('Session.apply: no recording-size limit', () => {
  it('runs past the size limit that stops call, until another limit', async () => {
    const limits = { sizeLimit: 100_000 };
    const what = `session_tree.c with ${JSON.stringify(limits)}, [50, 30, 70], mess(20, 2) (records about 40 KB, then loops over two lines)`;
    const called = (await calledWith([50, 30, 70], limits)).call('mess', 20, 2);
    expect(called.end, `${what}: call's end, which the size limit stops`).toEqual(limits);
    const session = await appliedWith([50, 30, 70], limits);
    expect(
      session.apply('mess', 20, 2),
      `${what}: apply's end, the statement limit, as apply records nothing`
    ).toEqual({ stepLimit: STATEMENT_LIMIT });
    expectSameAsReference(afterwards(session), `${what} with apply`);
  });

  it('finishes an operation that call would stop at the size limit, and keeps its tree', async () => {
    const limits = { sizeLimit: 1_000 };
    const what = `session_tree.c with ${JSON.stringify(limits)}`;
    const session = await appliedWith([50, 30, 70], limits);
    const shown = session.call('show');
    expect(shown.end, `${what}, [50, 30, 70]: call('show'), which records more than that`).toEqual(
      limits
    );
    expect(session.apply('insert', 20), `${what}: apply('insert', 20) on [50, 30, 70]`).toEqual({
      returned: true,
    });
    const called = await calledWith([50, 30, 70, 20]);
    const roots = (s: Session, run: (s: Session) => void) =>
      [1, 2, 3, 4].map(() => {
        run(s);
        return s.root();
      });
    expect(
      roots(session, (s) => s.apply('remove_min')),
      `${what}: [50, 30, 70] then apply('insert', 20), then root() after each of four apply('remove_min'), against [50, 30, 70, 20] built with call and four call('remove_min')`
    ).toEqual(roots(called, (s) => s.call('remove_min')));
  });
});

describe('Session.apply with call, snapshot and restore', () => {
  it('mixes with call, snapshot and restore, recording the same as call alone', async () => {
    const session = await calledWith([50, 30]);
    expect(
      session.apply('insert', 70),
      "[50, 30] built with call, then apply('insert', 70)"
    ).toEqual({ returned: true });
    const snapshot = session.snapshot();
    expectSameAsReference(afterwards(session), "[50, 30] with call, then apply('insert', 70)");

    session.restore(snapshot);
    session.apply('insert', 60);
    expect(
      session.call('show'),
      "restore the snapshot of [50, 30, 70], apply('insert', 60), call('show')"
    ).toEqual(reference.showAgain);

    session.restore(snapshot);
    session.apply('mess', 20, 0);
    session.apply('remove_min');
    session.call('remove_min');
    session.restore(snapshot);
    expectSameAsReference(
      afterwards(session),
      'restore the snapshot of [50, 30, 70] again, after a crashed apply and two remove_min'
    );

    session.restore(snapshot);
    session.apply('insert', 60);
    const withSixty = session.snapshot();
    session.call('insert', 20);
    session.apply('remove_min');
    session.restore(withSixty);
    expect(
      session.call('show'),
      "a snapshot taken after apply('insert', 60), restored after more operations: call('show')"
    ).toEqual(reference.showAgain);
  });
});
