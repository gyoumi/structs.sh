import { beforeAll, describe, expect, it } from 'vitest';
import { compileAndInstrument, compileSession } from './instrumenter';
import { recordRun, STATEMENT_LIMIT, type Step } from './recording';
import { NULL_DEREFERENCE_MESSAGE } from './run';
import { openSession, type OperationRun, type Session } from './session';
import type { Value } from './values';
import { CLANG_TIMEOUT, fixture } from './__tests__/recordingTestKit';

// openSession, step 1c in docs/structs-compiler.md ("Persistent Wasm session
// for interactive operations"). Needs the instrumenter built first:
// `pnpm run instrumenter` from the repo root.

/**
 * fixtures/session_tree.c: a small tree with no main (see fixtures/README.md).
 * Lines this file uses: create_node prints on 22; insert is lines 26-34; show
 * prints on 40; mess changes the tree on 59-62, then on 63 dereferences NULL
 * (how 0), loops on one line at 67 (how 1) or over 69-70 (how 2).
 */
const TREE_C = fixture('session_tree.c');
const TREE_LINE_COUNT = TREE_C.split('\n').length - 1;

/** The line in mess after its write, free and mallocs. */
const MESS_AFTER_CHANGES = 63;

const compiledForSession = async (name: string, source: string) => {
  const compiled = await compileSession(name, source);
  if (!compiled.ok)
    throw new Error(`${name} didn't compile with compileSession: ${compiled.errors}`);
  return compiled.wasm;
};

let treeWasm: Uint8Array<ArrayBuffer>;

/** What a session that never called anything odd records after building [50, 30, 70]. */
let reference: {
  root: string | null;
  show: OperationRun;
  insert60: OperationRun;
  showAgain: OperationRun;
};

/** "insert:27@0 insert:29@0 ... → {"returned":true}", for messages. */
const describeRun = (run: OperationRun) =>
  `${run.steps.map((s) => `${s.function}:${s.line}@${s.depth}`).join(' ') || 'no steps'} → ${JSON.stringify(run.end)}`;

/** A session on session_tree.c with `values` inserted in order, each insert checked. */
const sessionWith = async (values: number[], limits?: Parameters<typeof openSession>[1]) => {
  const session = await openSession(treeWasm, limits);
  values.forEach((value) => {
    const run = session.call('insert', value);
    expect(
      run.end,
      `session_tree.c, limits ${JSON.stringify(limits ?? 'default')}: insert(${value}) while building [${values}] (${describeRun(run)})`
    ).toEqual({ returned: true });
  });
  return session;
};

/** show, insert(60), show: what a later user of the session would see. */
const afterwards = (session: Session) => ({
  root: session.root(),
  show: session.call('show'),
  insert60: session.call('insert', 60),
  showAgain: session.call('show'),
});

/** The key of the node holding `value` in a step's heap. */
const keyOf = (step: Step | undefined, value: number) =>
  Object.entries(step?.heap ?? {}).find(([, entry]) => entry.value.value?.value === value)?.[0];

const expectSameAsReference = (actual: ReturnType<typeof afterwards>, what: string) => {
  expect(actual.root, `${what}: root()`).toBe(reference.root);
  expect(
    actual.show,
    `${what}, then show(): the same recording as a session that only built [50, 30, 70], addresses included`
  ).toEqual(reference.show);
  expect(
    actual.insert60,
    `${what}, then insert(60): the same recording as on that session, addresses included`
  ).toEqual(reference.insert60);
  expect(
    actual.showAgain,
    `${what}, then show() after insert(60): the same recording as on that session`
  ).toEqual(reference.showAgain);
};

/**
 * Steps without addresses: each node is named by the last value it held, a
 * pointer by the node it points to, and depth counted from the call.
 */
const comparable = (steps: Step[], depthOfCall: number) => {
  const valueAt = new Map<string, unknown>();
  steps.forEach((step) =>
    Object.entries(step.heap).forEach(([key, entry]) => valueAt.set(key, entry.value.value?.value))
  );
  const name = (pointer: string) =>
    pointer === '0x0' ? 'NULL' : valueAt.has(pointer) ? `node ${valueAt.get(pointer)}` : pointer;
  const plain = (value: Value): Value => {
    if (typeof value === 'string') return value.startsWith('0x') ? name(value) : value;
    if (Array.isArray(value)) return value.map(plain);
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
    return value;
  };
  return steps.map((step) => ({
    at: `${step.function}:${step.line}@${step.depth - depthOfCall}`,
    output: step.output,
    variables: Object.fromEntries(
      Object.entries(step.variables).map(([n, v]) => [
        n,
        `${v.typeName} ${JSON.stringify(plain(v.value))}`,
      ])
    ),
    heap: Object.fromEntries(
      Object.entries(step.heap).map(([key, entry]) => [
        name(key),
        `${entry.typeName} ${JSON.stringify(plain(Object.fromEntries(Object.entries(entry.value).map(([f, v]) => [f, v.value]))))}`,
      ])
    ),
    reads: step.reads.map(name),
  }));
};

beforeAll(async () => {
  treeWasm = await compiledForSession('session_tree.c', TREE_C);
  reference = afterwards(await sessionWith([50, 30, 70]));
}, CLANG_TIMEOUT);

describe('openSession: the root', () => {
  it('starts empty, and keeps the root each operation returns', async () => {
    const session = await openSession(treeWasm);
    expect(session.root(), 'session_tree.c, a new session: root()').toBeNull();

    const first = session.call('insert', 50);
    const key50 = keyOf(first.steps.at(-1), 50);
    expect(
      key50,
      `insert(50) into an empty tree: node 50 on the last step's heap (${describeRun(first)})`
    ).toMatch(/^0x[0-9a-f]+$/);
    expect(first.root, 'insert(50) into an empty tree: run.root, node 50’s heap key').toBe(key50);
    expect(session.root(), 'after insert(50) into an empty tree: root()').toBe(key50);

    const second = session.call('insert', 30);
    expect(
      second.steps[0]?.variables.node?.value,
      'insert(30) on [50]: node on its first step, the root passed in'
    ).toBe(key50);
    expect(
      second.steps[0]?.variables.value?.value,
      'insert(30) on [50]: value on its first step'
    ).toBe(30);
    expect(second.root, 'insert(30) on [50]: run.root, still node 50').toBe(key50);
    expect(session.root(), 'after insert(30) on [50]: root()').toBe(key50);
  });

  it('passes the root to an operation that returns nothing, and keeps it', async () => {
    const session = await sessionWith([50, 30]);
    const root = session.root();
    const shown = session.call('show');
    expect(shown.end, `show() on [50, 30]: how it ended (${describeRun(shown)})`).toEqual({
      returned: true,
    });
    expect(
      shown.steps[0]?.variables.node?.value,
      'show() on [50, 30]: node on its first step, the root passed in'
    ).toBe(root);
    expect(shown.root, 'show() on [50, 30], which returns void: run.root').toBe(root);
    expect(session.root(), 'after show() on [50, 30]: root()').toBe(root);
  });

  it('takes a new root from an operation, and goes back to an empty tree on NULL', async () => {
    const session = await sessionWith([50, 70]);
    const moved = session.call('remove_min');
    const key70 = keyOf(moved.steps.at(-1), 70);
    expect(moved.root, `remove_min() on [50, 70]: run.root, node 70 (${describeRun(moved)})`).toBe(
      key70
    );
    expect(session.root(), 'after remove_min() on [50, 70]: root(), node 70').toBe(key70);

    const emptied = session.call('remove_min');
    expect(emptied.end, `remove_min() on [70]: how it ended (${describeRun(emptied)})`).toEqual({
      returned: true,
    });
    expect(emptied.root, 'remove_min() on [70], returning NULL: run.root').toBeNull();
    expect(session.root(), 'after remove_min() on [70]: root()').toBeNull();
    const shown = session.call('show');
    expect(shown.steps[0]?.variables.node?.value, 'show() on the emptied tree: node is NULL').toBe(
      '0x0'
    );

    const refilled = session.call('insert', 40);
    expect(refilled.root, 'insert(40) into the emptied tree: run.root, node 40').toBe(
      keyOf(refilled.steps.at(-1), 40)
    );
  });
});

describe('openSession: what call returns', () => {
  it('records the call synchronously, from depth 0, ending in returned', async () => {
    const session = await sessionWith([50, 30]);
    const run = session.call('insert', 20);
    expect(
      run instanceof Promise,
      'insert(20) on [50, 30]: call returns the run itself, not a promise'
    ).toBe(false);
    expect(run.end, 'insert(20) on [50, 30]: end').toEqual({ returned: true });
    expect(run.outputBeforeFirstStep, 'insert(20) on [50, 30]: outputBeforeFirstStep').toBe('');
    expect(
      run.steps.map((s) => `${s.function}:${s.line}@${s.depth}`),
      'insert(20) on [50, 30]: steps as function:line@depth'
    ).toEqual([
      'insert:27@0',
      'insert:29@0',
      'insert:30@0',
      'insert:27@1',
      'insert:29@1',
      'insert:30@1',
      'insert:27@2',
      'insert:28@2',
      'create_node:18@3',
      'create_node:19@3',
      'create_node:20@3',
      'create_node:21@3',
      'create_node:22@3',
      'create_node:23@3',
      'insert:34@2',
      'insert:33@1',
      'insert:34@1',
      'insert:33@0',
      'insert:34@0',
    ]);
  });

  it('puts output without a newline on the step that printed it', async () => {
    const session = await sessionWith([50, 30, 70]);
    const shown = session.call('show');
    const printed = (run: OperationRun) =>
      run.steps.flatMap((s) =>
        s.output ? [`${s.function}:${s.line} ${JSON.stringify(s.output)}`] : []
      );
    expect(
      printed(shown),
      'show() on [50, 30, 70] (printf("%d ") on line 40): steps with output'
    ).toEqual(['show:40 "30 "', 'show:40 "50 "', 'show:40 "70 "']);
    const inserted = session.call('insert', 60);
    expect(printed(inserted), 'insert(60) (printf("+%d") on line 22): steps with output').toEqual([
      'create_node:22 "+60"',
    ]);
  });

  it(
    'gives the same steps recordRun records for the function called from a main',
    async () => {
      const calls = ['root = insert(root, 40);', 'show(root);', 'root = remove_min(root);'];
      const main = [
        'int main(void) {',
        '    setvbuf(stdout, NULL, _IONBF, 0);',
        '    struct node *root = NULL;',
        ...[50, 30, 70, 20].map((v) => `    root = insert(root, ${v});`),
        ...calls.map((call) => `    ${call}`),
        '    return 0;',
        '}',
      ];
      const compiled = await compileAndInstrument('tree_main.c', `${TREE_C}${main.join('\n')}\n`);
      if (!compiled.ok) throw new Error(compiled.errors);
      const recording = await recordRun(compiled.wasm);
      const callSteps = (call: string) => {
        const line = TREE_LINE_COUNT + 1 + main.indexOf(`    ${call}`);
        const at = recording.steps.findIndex((s) => s.function === 'main' && s.line === line);
        const end = recording.steps.findIndex((s, i) => i > at && s.depth === 0);
        return recording.steps.slice(at + 1, end);
      };

      const session = await sessionWith([50, 30, 70, 20]);
      const runs = [session.call('insert', 40), session.call('show'), session.call('remove_min')];
      calls.forEach((call, i) => {
        expect(
          comparable(runs[i].steps, 0),
          `session_tree.c, [50, 30, 70, 20] then ${call} in a session, against tree_main.c recorded by recordRun (main at depth 0, stdout unbuffered): function, line, depth, output, variables, heap and reads, with addresses as the node they point to`
        ).toEqual(comparable(callSteps(call), 1));
      });
    },
    CLANG_TIMEOUT
  );
});

describe('openSession: limits', () => {
  it.each([
    // One show() on [50, 30, 70] runs about 28 statements and records about
    // 4 KB; thirty run about 840 and record about 116 KB (measured with
    // recordRun on the same calls from a main).
    ['statements', { statementLimit: 60 }],
    ['recording size', { sizeLimit: 20_000 }],
  ])('counts the %s limit afresh for each call', async (what, limits) => {
    const session = await sessionWith([50, 30, 70], limits);
    for (let i = 1; i <= 30; i++) {
      const run = session.call('show');
      expect(
        run.end,
        `session_tree.c with ${JSON.stringify(limits)} (${what}): show() call ${i} of 30 on [50, 30, 70], each well within the limit alone (${describeRun(run)})`
      ).toEqual({ returned: true });
    }
  });

  it('stops a call at the debugger’s statement limit by default', async () => {
    const session = await sessionWith([50, 30, 70]);
    const run = session.call('mess', 0, 1);
    expect(run.end, 'mess(0, 1) (a one-line loop on line 67) with default limits: end').toEqual({
      stepLimit: STATEMENT_LIMIT,
    });
  });
});

describe('openSession: a call that does not return changes nothing', () => {
  it.each([
    { stop: 'a NULL dereference', limits: {}, how: 0, end: { crashed: NULL_DEREFERENCE_MESSAGE } },
    {
      stop: 'the statement limit',
      limits: { statementLimit: 500 },
      how: 1,
      end: { stepLimit: 500 },
    },
    {
      stop: 'the time limit',
      limits: { statementLimit: 1_000_000_000, timeLimitMs: 300 },
      how: 1,
      end: { timeLimit: 300 },
    },
    // mess(20, ...) records about 40 KB before its loop.
    { stop: 'the size limit', limits: { sizeLimit: 100_000 }, how: 2, end: { sizeLimit: 100_000 } },
  ])(
    'rolls back the tree, root and heap after $stop, 20 calls deep',
    async ({ stop, limits, how, end }) => {
      const what = `session_tree.c with ${JSON.stringify(limits)}, [50, 30, 70], mess(20, ${how}) stopped by ${stop}`;
      const session = await sessionWith([50, 30, 70], limits);
      const rootBefore = session.root();
      const failed = session.call('mess', 20, how);
      expect(failed.end, `${what}: end (${describeRun(failed)})`).toEqual(end);
      expect(
        failed.steps.some(
          (s) => s.function === 'mess' && s.line === MESS_AFTER_CHANGES && s.depth === 20
        ),
        `${what}: the steps returned reach line ${MESS_AFTER_CHANGES} at depth 20, after its write, free and mallocs (${describeRun(failed)})`
      ).toBe(true);
      expect(failed.root, `${what}: run.root, the root before the call`).toBe(rootBefore);
      expectSameAsReference(afterwards(session), what);
    }
  );
});

describe('openSession: snapshots', () => {
  it('restores a snapshot any number of times, unchanged by later calls, with the same addresses', async () => {
    const session = await sessionWith([50, 30, 70]);
    const snapshot = session.snapshot();
    const rootThen = session.root();
    const first = session.call('insert', 60);

    session.call('insert', 20);
    session.call('remove_min');
    session.call('remove_min');
    session.restore(snapshot);
    expect(
      session.root(),
      '[50, 30, 70] snapshot, insert 60 and 20, remove_min twice, restore: root()'
    ).toBe(rootThen);
    expect(
      session.call('insert', 60),
      'after the first restore: insert(60), as right after the snapshot, addresses included'
    ).toEqual(first);

    session.call('remove_min');
    session.call('remove_min');
    session.call('remove_min');
    session.restore(snapshot);
    expect(
      session.root(),
      'after emptying the tree and restoring the same snapshot again: root()'
    ).toBe(rootThen);
    expect(
      session.call('insert', 60),
      'after the second restore: insert(60), as right after the snapshot'
    ).toEqual(first);
  });

  it('restores an empty tree', async () => {
    const session = await openSession(treeWasm);
    const empty = session.snapshot();
    session.call('insert', 50);
    session.call('insert', 30);
    session.restore(empty);
    expect(
      session.root(),
      'a new session’s snapshot, insert 50 and 30, restore: root()'
    ).toBeNull();
    const fresh = await openSession(treeWasm);
    expect(
      session.call('insert', 50),
      'insert(50) after restoring the empty snapshot, against a new session’s'
    ).toEqual(fresh.call('insert', 50));
  });

  it('restores a snapshot taken before memory grew', async () => {
    const session = await sessionWith([50, 30, 70]);
    const snapshot = session.snapshot();
    const first = session.call('insert', 60);
    session.restore(snapshot);
    const grown = session.call('grow', 32);
    expect(grown.end, 'grow(32), mallocing 32 blocks of 1 MB: end').toEqual({ returned: true });
    session.restore(snapshot);
    expect(session.root(), 'grow(32) then restore the snapshot from before it: root()').toBe(
      reference.root
    );
    expect(
      session.call('insert', 60),
      'grow(32) then restore the snapshot from before it: insert(60), as right after the snapshot'
    ).toEqual(first);
  });
});

describe('openSession: errors', () => {
  const SMALL = [
    'struct node { int value; struct node *left; struct node *right; };',
    '//@structs tree(struct node, value: value, left: left, right: right)',
    'OP',
    'struct node *insert(struct node *node, int value) {',
    '    return node;',
    '}',
  ].join('\n');
  const small = (op: string) => SMALL.replace('OP', op);

  it(
    'fails, naming the function, when an operation’s function isn’t exported',
    async () => {
      const compiled = await compileAndInstrument(
        'with_main.c',
        `${small('//@structs op(insert, "Insert", value: int)')}\nint main(void) {\n    return 0;\n}\n`
      );
      if (!compiled.ok) throw new Error(compiled.errors);
      await expect(
        openSession(compiled.wasm),
        'with_main.c, compiled with a main by compileAndInstrument, so insert isn’t exported: openSession rejects naming insert'
      ).rejects.toThrow(/insert/);
    },
    CLANG_TIMEOUT
  );

  it.each([
    ['no arguments', '//@structs op(insert, "Insert")'],
    ['two arguments', '//@structs op(insert, "Insert", value: int, extra: int)'],
  ])(
    'fails, naming the function, when it takes the root and one int but the annotation lists %s',
    async (what, op) => {
      const wasm = await compiledForSession('params.c', small(op));
      await expect(
        openSession(wasm),
        `params.c, insert(struct node *, int) annotated ${op}: openSession rejects naming insert`
      ).rejects.toThrow(/insert/);
    },
    CLANG_TIMEOUT
  );

  it(
    'fails when the wasm has no structs.visual section',
    async () => {
      const wasm = await compiledForSession('plain.c', small('').replaceAll('//@structs', '//'));
      await expect(
        openSession(wasm),
        'plain.c, with no //@structs annotations: openSession rejects, naming the section'
      ).rejects.toThrow(/structs\.visual/);
    },
    CLANG_TIMEOUT
  );

  it('throws without running anything for an unknown operation or the wrong number of arguments', async () => {
    const session = await sessionWith([50, 30, 70]);
    const attempts: [string, number[]][] = [
      ['nope', []],
      ['create_node', [5]],
      ['insert', []],
      ['insert', [1, 2]],
      ['show', [1]],
      ['mess', [1]],
    ];
    attempts.forEach(([fn, args]) => {
      expect(
        () => session.call(fn, ...args),
        `session_tree.c, [50, 30, 70]: call('${fn}'${args.map((a) => `, ${a}`).join('')}) throws`
      ).toThrow();
    });
    expectSameAsReference(afterwards(session), `after ${attempts.length} calls that threw`);
  });
});
