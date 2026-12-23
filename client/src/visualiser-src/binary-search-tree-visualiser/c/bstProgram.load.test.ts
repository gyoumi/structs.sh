import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshBstProgram, holdBstCompiles } from '@/test/bstOpening';
import {
  type BstLoadEvent,
  type BstLoadState,
  type BstProgram,
  bstLoadReducer,
} from './bstProgram';

// Opening bst.c, step 3 in docs/structs-compiler.md ("Opening the program"):
// bstLoadReducer, a pure reducer over opening, open and failed, with
// `attempt` from 1 and one more for each retry; and the module itself
// opening, failing and opening on retry, with only WebAssembly.compile held
// back (test/bstOpening.ts).

const PROGRAM: BstProgram = { code: () => 'fake program', run: () => [] };
const OTHER: BstProgram = { code: () => 'another fake program', run: () => [] };

const show = (value: BstLoadState | BstLoadEvent) =>
  JSON.stringify(value, (key, v) =>
    key === 'program' ? (v === PROGRAM ? 'PROGRAM' : v === OTHER ? 'OTHER' : v) : v
  );

const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach((v) => typeof v !== 'function' && deepFreeze(v));
  }
  return value;
};

const STATES: Record<string, () => BstLoadState> = {
  'opening attempt 1': () => ({ status: 'opening', attempt: 1 }),
  'opening attempt 3': () => ({ status: 'opening', attempt: 3 }),
  open: () => ({ status: 'open', program: PROGRAM }),
  'failed attempt 1': () => ({ status: 'failed', attempt: 1 }),
  'failed attempt 3': () => ({ status: 'failed', attempt: 3 }),
};

const EVENTS: Record<string, () => BstLoadEvent> = {
  'opened 1': () => ({ type: 'opened', attempt: 1, program: OTHER }),
  'opened 2': () => ({ type: 'opened', attempt: 2, program: OTHER }),
  'opened 3': () => ({ type: 'opened', attempt: 3, program: OTHER }),
  'failed 1': () => ({ type: 'failed', attempt: 1 }),
  'failed 2': () => ({ type: 'failed', attempt: 2 }),
  'failed 3': () => ({ type: 'failed', attempt: 3 }),
  retry: () => ({ type: 'retry' }),
};

/** What each state and event give. Anything else returns the same state object. */
const CHANGES: Record<string, Record<string, BstLoadState>> = {
  'opening attempt 1': {
    'opened 1': { status: 'open', program: OTHER },
    'failed 1': { status: 'failed', attempt: 1 },
  },
  'opening attempt 3': {
    'opened 3': { status: 'open', program: OTHER },
    'failed 3': { status: 'failed', attempt: 3 },
  },
  open: {},
  'failed attempt 1': { retry: { status: 'opening', attempt: 2 } },
  'failed attempt 3': { retry: { status: 'opening', attempt: 4 } },
};

const CASES = Object.keys(STATES).flatMap((state) =>
  Object.keys(EVENTS).map((event) => ({ state, event, change: CHANGES[state][event] }))
);

describe('bstLoadReducer', () => {
  it.each(CASES.filter((c) => c.change))('$state + $event', ({ state, event, change }) => {
    const before = deepFreeze(STATES[state]());
    const action = deepFreeze(EVENTS[event]());
    const after = bstLoadReducer(before, action);
    expect(
      show(after),
      `bstLoadReducer(${show(before)}, ${show(action)}): the next state (programs shown by name)`
    ).toBe(show(change!));
    if (change!.status === 'open') {
      expect(
        after.status === 'open' && after.program,
        `bstLoadReducer(${show(before)}, ${show(action)}): the program is the one the event carries`
      ).toBe(OTHER);
    }
  });

  it.each(CASES.filter((c) => !c.change))(
    '$state + $event: ignored, the same state object',
    ({ state, event }) => {
      const before = deepFreeze(STATES[state]());
      const action = deepFreeze(EVENTS[event]());
      const after = bstLoadReducer(before, action);
      expect(
        after,
        `bstLoadReducer(${show(before)}, ${show(action)}): a result from another attempt, or an event this state has no use for, returns the same state object (got ${show(after)})`
      ).toBe(before);
    }
  );

  it('changes neither the state nor the event it is given', () => {
    CASES.forEach(({ state, event }) => {
      const before = STATES[state]();
      const action = EVENTS[event]();
      const [beforeText, actionText] = [show(before), show(action)];
      deepFreeze(before);
      deepFreeze(action);
      expect(
        () => bstLoadReducer(before, action),
        `bstLoadReducer(${beforeText}, ${actionText}) with both frozen: doesn't write to them`
      ).not.toThrow();
      expect(
        [show(before), show(action)],
        `bstLoadReducer(${beforeText}, ${actionText}): the state and event afterwards`
      ).toEqual([beforeText, actionText]);
    });
  });
});

describe('the module opening bst.c', () => {
  let hold: ReturnType<typeof holdBstCompiles> | null = null;
  afterEach(() => {
    hold?.release();
    hold = null;
    vi.resetModules();
  });

  it('starts opening as soon as it loads, at attempt 1, and opens', async () => {
    hold = holdBstCompiles();
    const { bstLoadState, openBst } = await freshBstProgram();
    await vi.waitFor(() =>
      expect(hold!.compiles(), 'compiles of bst.c started once bstProgram has loaded').toBe(1)
    );
    expect(bstLoadState(), 'bstLoadState() while compiling bst.c is held back').toEqual({
      status: 'opening',
      attempt: 1,
    });
    const opening = openBst();
    hold.open(1);
    const program = await opening;
    expect(bstLoadState(), 'bstLoadState() once openBst() resolved').toEqual({
      status: 'open',
      program,
    });
    expect(program.code('insert'), "the opened program's code('insert')").toContain('insert');
    expect(hold.compiles(), 'compiles of bst.c started in all: once for the app').toBe(1);
  });

  it('fails, then opens when openBst tries again', async () => {
    hold = holdBstCompiles();
    const { bstLoadState, openBst } = await freshBstProgram();
    await vi.waitFor(() => expect(hold!.compiles(), 'compiles of bst.c started').toBe(1));
    hold.fail(1);
    await vi.waitFor(() =>
      expect(bstLoadState(), 'bstLoadState() after compiling bst.c failed').toEqual({
        status: 'failed',
        attempt: 1,
      })
    );
    const retried = openBst();
    expect(
      bstLoadState(),
      'bstLoadState() right after openBst() is called in the failed state: retry adds one to attempt'
    ).toEqual({ status: 'opening', attempt: 2 });
    await vi.waitFor(() =>
      expect(hold!.compiles(), 'compiles of bst.c started after the retry').toBe(2)
    );
    hold.open(2);
    const program = await retried;
    expect(bstLoadState(), 'bstLoadState() once the retry opened bst.c').toEqual({
      status: 'open',
      program,
    });
    expect(
      program.run('inorder_traversal', [2, 1, 3]).length,
      "the program opened on retry: run('inorder_traversal', [2, 1, 3]) gives steps"
    ).toBeGreaterThan(0);
  });

  it('counts each failed attempt', async () => {
    hold = holdBstCompiles();
    const { bstLoadState, openBst } = await freshBstProgram();
    await vi.waitFor(() => expect(hold!.compiles(), 'compiles of bst.c started').toBe(1));
    hold.fail(1);
    await vi.waitFor(() => expect(bstLoadState().status, 'after attempt 1 failed').toBe('failed'));
    openBst().catch(() => {});
    await vi.waitFor(() => expect(hold!.compiles(), 'compiles after the first retry').toBe(2));
    hold.fail(2);
    await vi.waitFor(() =>
      expect(bstLoadState(), 'bstLoadState() after attempt 2 failed too').toEqual({
        status: 'failed',
        attempt: 2,
      })
    );
    const third = openBst();
    expect(bstLoadState(), 'bstLoadState() after the second retry').toEqual({
      status: 'opening',
      attempt: 3,
    });
    await vi.waitFor(() => expect(hold!.compiles(), 'compiles after the second retry').toBe(3));
    hold.open(3);
    await expect(third, 'openBst() for attempt 3, which opens').resolves.toBeDefined();
    expect(bstLoadState().status, 'bstLoadState() after attempt 3 opened').toBe('open');
  });
});
