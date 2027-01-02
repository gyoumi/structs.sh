// driftKeyPlan.ts: keyboard-only curated plans and pure key-effect reducer for
// `linked-list-index-drift`. Verifies even/odd game plans across before,
// running, and over phases (invalid boundary deletes, mid-queue invalidation,
// empty-list delete, all submitBy/key variants, natural try-0 finish for
// Skip->Run handoff, and Share-avoiding over wrap) and every branch of
// driftKeyEffectOf plus a full 3-try keyboard game integration walk.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import { simulateDrift, validateQueue } from './driftChecks.ts';
import { DRIFT_GOAL, DRIFT_START, DRIFT_TARGET } from './driftPlan.ts';
import { AWAY_WATCH, driftWatchTransition } from './driftWatch.ts';
import { KEYS } from './keyEvents.ts';
import { transitionChecks } from './playbackTestKit.mjs';
import { SPEED_CLOSED } from './speedKeys.ts';
import { TOOL_KEYS } from './toolKeys.ts';

const {
  INITIAL_DRAFT_RESET, draftResetDifference, draftResetTransition, driftKeyEffectOf, driftKeyGameActs, driftSpeedEventOf,
} = await import('./driftKeyPlan.ts');
const { DRIFT_AWAY, driftFocusTransition, driftStopsOf } = await import('./driftFocusWatch.ts');

const SUBMIT_MODES = new Set(['enterInInput', 'enterInValue', 'enterOnAdd', 'spaceOnAdd']);
const NONE = { drift: null, focus: null, words: [] };
const on = (stop, byKey = true) => ({ status: 'on', stop, byKey });
const nowhere = (from) => ({ status: 'nowhere', from });
const WRAPPED = { status: 'wrapped' };

const UNSOLVED_OPS = [{ kind: 'insert', value: 5, index: 0 }];
const CHEAP_OPS = [
  { kind: 'delete', index: 0 },
  { kind: 'insert', value: 5, index: 2 },
];
const INVALID_OPS = [{ kind: 'delete', index: 4 }];
const FOUR_DELETES = [
  { kind: 'delete', index: 0 },
  { kind: 'delete', index: 0 },
  { kind: 'delete', index: 0 },
  { kind: 'delete', index: 0 },
];

const editor = (overrides = {}) => ({
  start: DRIFT_START.map(String),
  target: DRIFT_TARGET.map(String),
  kind: 'insert',
  valueInput: '5',
  indexInput: '0',
  kindDisabled: false,
  valueDisabled: false,
  indexDisabled: false,
  addDisabled: false,
  clearDisabled: true,
  runDisabled: true,
  skipDisabled: true,
  hint: '',
  items: [],
  hasKeyboardHelp: false,
  ...overrides,
});

const readyWatch = (ops = [], tries = []) => ({
  status: 'ready', arrival: 'a1', ops, tries, lastSim: null, drawingFinal: false, skipUnreachable: null, moves: ops.length, runs: tries.length,
});
const runningWatch = (ops = UNSOLVED_OPS, tries = []) => ({
  status: 'running', arrival: 'a1', runId: 'a1:1', ops, tries, sim: simulateDrift(DRIFT_START, DRIFT_TARGET, DRIFT_GOAL, ops),
  skipped: false, runningSamples: 0, sawSkipReachable: false, skipUnreachable: null, moves: 2, runs: tries.length + 1,
});
const scoringWatch = (ops = UNSOLVED_OPS) => ({
  status: 'scoring', arrival: 'a1', runId: 'a1:1', ops, tries: [], sim: simulateDrift(DRIFT_START, DRIFT_TARGET, DRIFT_GOAL, ops),
  skipUnreachable: null, moves: 3, runs: 1,
});
const overWatch = (ops = CHEAP_OPS) => {
  const sim = simulateDrift(DRIFT_START, DRIFT_TARGET, DRIFT_GOAL, ops);
  return { status: 'over', arrival: 'a1', ops, tries: [sim.tried, sim.tried, sim.tried], lastSim: sim, skipUnreachable: null, moves: 10, runs: 3 };
};

const READY_STOPS = ['goBack', 'home', 'about', 'theme', 'kind', 'value', 'index', 'add', 'clear', 'remove:0', 'drawing:0', 'toolbar', 'speed', 'run'];
const RUNNING_STOPS = ['goBack', 'home', 'about', 'theme', 'drawing:0', 'toolbar', 'slider', 'speed', 'skip'];
const OVER_STOPS = ['goBack', 'home', 'about', 'theme', 'drawing:0', 'toolbar', 'slider', 'speed', 'share'];

/** Replays addOp / remove / clear actions in `acts` to obtain the resulting queued ops. */
function replayQueue(acts) {
  let ops = [];
  for (const act of acts) {
    if (act.type === 'addOp') ops = [...ops, act.op];
    else if (act.type === 'remove') ops = ops.filter((_, i) => i !== act.index);
    else if (act.type === 'clear') ops = [];
  }
  return ops;
}

const expectEffect = (code, watch, focus, stops, seenEditor, expected, why) => {
  const got = driftKeyEffectOf(
    code,
    deepFreeze(watch),
    deepFreeze(focus),
    deepFreeze(stops),
    seenEditor === null ? null : deepFreeze(seenEditor),
  );
  assert.deepEqual(
    got,
    expected,
    `driftKeyEffectOf(${code}, ${watch.status}, ${show(focus)}, stops, ${seenEditor === null ? 'null' : 'editor'}): expected ${show(expected)} because ${why}; got ${show(got)}`,
  );
};

describe('driftKeyGameActs: curated keyboard plans across phases and games', () => {
  it('over phase tabs past share without activating it, then advances with next', () => {
    for (const gameIndex of [0, 1]) {
      const acts = driftKeyGameActs(gameIndex, 3, 'over');
      assert.ok(
        acts.some((a) => a.type === 'tab' && Number.isInteger(a.count) && a.count >= 1),
        `driftKeyGameActs(${gameIndex}, 3, 'over'): expected at least one tab action; got ${show(acts)}`,
      );
      assert.deepEqual(
        acts.at(-1),
        { type: 'next' },
        `driftKeyGameActs(${gameIndex}, 3, 'over'): last act must be { type: 'next' }; got ${show(acts)}`,
      );
      assert.equal(
        acts.some((a) => ['run', 'skip', 'clear', 'remove', 'addOp'].includes(a.type)),
        false,
        `driftKeyGameActs(${gameIndex}, 3, 'over'): must not activate game buttons or share; got ${show(acts)}`,
      );
    }
  });

  it('running phase lets try 0 finish naturally and tabs, holds, then skips tries 1 (enter) and 2 (space)', () => {
    for (const gameIndex of [0, 1]) {
      assert.deepEqual(
        driftKeyGameActs(gameIndex, 0, 'running'),
        [],
        `driftKeyGameActs(${gameIndex}, 0, 'running'): try 0 must finish naturally for Skip->Run handoff`,
      );
      for (const [tryIndex, wantKey] of [[1, 'enter'], [2, 'space']]) {
        const acts = driftKeyGameActs(gameIndex, tryIndex, 'running');
        assert.ok(
          acts.some((a) => a.type === 'tab' && Number.isInteger(a.count) && a.count >= 1),
          `driftKeyGameActs(${gameIndex}, ${tryIndex}, 'running'): expected tab act; got ${show(acts)}`,
        );
        const holdAt = acts.findIndex((a) => a.type === 'hold' && a.ms > 0);
        assert.ok(
          holdAt >= 0 && holdAt < acts.length - 1,
          `driftKeyGameActs(${gameIndex}, ${tryIndex}, 'running'): expected positive hold before skip; got ${show(acts)}`,
        );
        assert.deepEqual(
          acts.at(-1),
          { type: 'skip', key: wantKey },
          `driftKeyGameActs(${gameIndex}, ${tryIndex}, 'running'): expected final skip by ${wantKey}; got ${show(acts)}`,
        );
      }
    }
  });

  it('even game before-phase covers boundary delete, mid-queue invalidation, valid draft while invalid, all submitBy modes, and unsolved -> costly -> cheap', () => {
    const try0 = driftKeyGameActs(0, 0, 'before');
    assert.ok(
      try0.some((a) => a.type === 'draft' && a.kind === 'delete' && a.index === '4' && a.submitInvalidEnter === true),
      `game 0 try 0: expected boundary invalid delete(4) draft with submitInvalidEnter; got ${show(try0)}`,
    );
    assert.ok(
      try0.some((a) => a.type === 'addOp' && a.op.kind === 'insert' && a.op.value === 9 && a.op.index === 4 && a.submitBy === 'enterInInput'),
      `game 0 try 0: expected insert(9, 4) submitted via enterInInput; got ${show(try0)}`,
    );
    assert.ok(
      try0.some((a) => a.type === 'addOp' && a.op.kind === 'delete' && a.op.index === 4 && a.submitBy === 'enterOnAdd'),
      `game 0 try 0: expected delete(4) submitted via enterOnAdd; got ${show(try0)}`,
    );
    const removeAt = try0.findIndex((a) => a.type === 'remove' && a.index === 0 && a.key === 'enter');
    const clearAt = try0.findIndex((a) => a.type === 'clear' && a.key === 'enter');
    assert.ok(removeAt >= 0 && clearAt > removeAt, `game 0 try 0: expected remove(0, enter) before clear(enter); got ${show(try0)}`);
    const invalidQ = validateQueue(DRIFT_START.length, replayQueue(try0.slice(0, removeAt + 1)));
    assert.equal(invalidQ.status, 'invalid', `game 0 try 0: removing index 0 must trigger mid-queue invalidation; got ${show(invalidQ)}`);
    assert.ok(
      try0.slice(removeAt + 1, clearAt).some((a) => a.type === 'draft' && a.kind === 'insert' && a.value !== '' && a.index !== '' && a.submitInvalidEnter === true),
      `game 0 try 0: expected valid insert draft with submitInvalidEnter while queue is invalid; got ${show(try0.slice(removeAt + 1, clearAt))}`,
    );
    assert.ok(
      try0.slice(clearAt + 1).some((a) => a.type === 'addOp' && a.op.kind === 'insert' && a.op.value === 5 && a.op.index === 0 && a.submitBy === 'spaceOnAdd'),
      `game 0 try 0: expected UNSOLVED insert(5, 0) via spaceOnAdd after clear; got ${show(try0.slice(clearAt + 1))}`,
    );
    assert.deepEqual(try0.slice(-2), [{ type: 'speed5x' }, { type: 'run', key: 'enter' }], `game 0 try 0: expected speed5x then run(enter); got ${show(try0.slice(-2))}`);
    const sim0 = simulateDrift(DRIFT_START, DRIFT_TARGET, DRIFT_GOAL, replayQueue(try0));
    assert.equal(sim0.tried.kind, 'missed', `game 0 try 0 final ops should miss target; got ${show(sim0)}`);

    const try1 = driftKeyGameActs(0, 1, 'before');
    assert.deepEqual(try1[0], { type: 'clear', key: 'space' }, `game 0 try 1: expected clear(space) first; got ${show(try1[0])}`);
    assert.deepEqual(try1.slice(-2), [{ type: 'speedSlow' }, { type: 'run', key: 'space' }], `game 0 try 1: expected speedSlow then run(space) so Skip beats natural end; got ${show(try1.slice(-2))}`);
    const sim1 = simulateDrift(DRIFT_START, DRIFT_TARGET, DRIFT_GOAL, replayQueue(try1));
    assert.deepEqual(sim1.tried, { kind: 'solved', score: 14, goal: false }, `game 0 try 1 should simulate COSTLY (score 14, goal false); got ${show(sim1)}`);

    const try2 = driftKeyGameActs(0, 2, 'before');
    assert.deepEqual(try2[0], { type: 'clear', key: 'enter' }, `game 0 try 2: expected clear(enter) first; got ${show(try2[0])}`);
    assert.ok(
      try2.some((a) => a.type === 'addOp' && a.op.kind === 'insert' && a.op.value === 99 && a.op.index === 0 && a.submitBy === 'enterInInput'),
      `game 0 try 2: expected extra insert(99, 0) via enterInInput; got ${show(try2)}`,
    );
    assert.ok(
      try2.some((a) => a.type === 'remove' && a.index === 2 && a.key === 'space'),
      `game 0 try 2: expected remove(2, space) removing extra op; got ${show(try2)}`,
    );
    assert.deepEqual(try2.slice(-2), [{ type: 'speedSlow' }, { type: 'run', key: 'enter' }], `game 0 try 2: expected speedSlow then run(enter) so Skip beats natural end; got ${show(try2.slice(-2))}`);
    const sim2 = simulateDrift(DRIFT_START, DRIFT_TARGET, DRIFT_GOAL, replayQueue(try2));
    assert.deepEqual(sim2.tried, { kind: 'solved', score: 5, goal: true }, `game 0 try 2 should simulate CHEAP (score 5 <= goal 6); got ${show(sim2)}`);
  });

  it('odd game before-phase empties list for empty-list delete draft and runs cheap -> unsolved -> costly', () => {
    const try0 = driftKeyGameActs(1, 0, 'before');
    const clearAt = try0.findIndex((a) => a.type === 'clear' && a.key === 'space');
    assert.ok(clearAt >= 5, `game 1 try 0: expected 4 deletes + empty-list draft before clear(space); got ${show(try0)}`);
    const beforeClear = try0.slice(0, clearAt);
    const deleteAdds = beforeClear.filter((a) => a.type === 'addOp' && a.op.kind === 'delete' && a.op.index === 0);
    assert.equal(deleteAdds.length, 4, `game 1 try 0: expected 4 delete(0) ops to empty start list; got ${show(beforeClear)}`);
    const emptyDraftAt = beforeClear.findIndex((a) => a.type === 'draft' && a.kind === 'delete' && a.index === '0' && a.submitInvalidEnter === true);
    const lastDeleteAt = beforeClear.findLastIndex((a) => a.type === 'addOp');
    assert.ok(emptyDraftAt > lastDeleteAt, `game 1 try 0: empty-list delete draft must come after all 4 deletes; got ${show(beforeClear)}`);
    assert.deepEqual(try0.slice(-2), [{ type: 'speed5x' }, { type: 'run', key: 'space' }], `game 1 try 0: expected speed5x then run(space); got ${show(try0.slice(-2))}`);
    assert.deepEqual(simulateDrift(DRIFT_START, DRIFT_TARGET, DRIFT_GOAL, replayQueue(try0)).tried, { kind: 'solved', score: 5, goal: true }, 'game 1 try 0 runs CHEAP');

    const try1 = driftKeyGameActs(1, 1, 'before');
    assert.deepEqual(try1[0], { type: 'clear', key: 'enter' }, `game 1 try 1: expected clear(enter); got ${show(try1[0])}`);
    assert.deepEqual(try1.slice(-2), [{ type: 'speedSlow' }, { type: 'run', key: 'enter' }], `game 1 try 1: expected speedSlow then run(enter) so Skip beats natural end; got ${show(try1.slice(-2))}`);
    assert.equal(simulateDrift(DRIFT_START, DRIFT_TARGET, DRIFT_GOAL, replayQueue(try1)).tried.kind, 'missed', 'game 1 try 1 runs UNSOLVED');

    const try2 = driftKeyGameActs(1, 2, 'before');
    assert.deepEqual(try2[0], { type: 'clear', key: 'space' }, `game 1 try 2: expected clear(space); got ${show(try2[0])}`);
    assert.deepEqual(try2.slice(-2), [{ type: 'speedSlow' }, { type: 'run', key: 'space' }], `game 1 try 2: expected speedSlow then run(space) so Skip beats natural end; got ${show(try2.slice(-2))}`);
    assert.deepEqual(simulateDrift(DRIFT_START, DRIFT_TARGET, DRIFT_GOAL, replayQueue(try2)).tried, { kind: 'solved', score: 14, goal: false }, 'game 1 try 2 runs COSTLY');
  });

  it('repeats by gameIndex parity, exercises all four submitBy modes, and restricts enterInValue to insert ops', () => {
    const seenModes = new Set();
    for (const phase of ['before', 'running', 'over']) {
      for (const tryIndex of [0, 1, 2]) {
        assert.deepEqual(driftKeyGameActs(2, tryIndex, phase), driftKeyGameActs(0, tryIndex, phase), `game 2 mirrors game 0 for (${tryIndex}, ${phase})`);
        assert.deepEqual(driftKeyGameActs(3, tryIndex, phase), driftKeyGameActs(1, tryIndex, phase), `game 3 mirrors game 1 for (${tryIndex}, ${phase})`);
        for (const act of driftKeyGameActs(0, tryIndex, phase).concat(driftKeyGameActs(1, tryIndex, phase))) {
          if (act.type === 'addOp') {
            assert.ok(SUBMIT_MODES.has(act.submitBy), `addOp ${show(act)} must use a valid DriftKeySubmit`);
            seenModes.add(act.submitBy);
            if (act.submitBy === 'enterInValue') assert.equal(act.op.kind, 'insert', `enterInValue addOp ${show(act)} must be insert (delete has no Value input)`);
          }
        }
      }
    }
    assert.deepEqual(seenModes, SUBMIT_MODES, `curated games must exercise all four submitBy modes ${show([...SUBMIT_MODES])}; saw ${show([...seenModes])}`);
  });
});

describe('DraftResetWatch: INITIAL_DRAFT_RESET, draftResetTransition, and draftResetDifference', () => {
  const [IDLE, EXPECT_BLANK] = [{ status: 'idle' }, { status: 'expectBlank' }];
  const { same, after } = transitionChecks('draftResetTransition', draftResetTransition);

  it('exports idle initial state and transitions purely with identity on no-ops', () => {
    assert.deepEqual(INITIAL_DRAFT_RESET, IDLE, `INITIAL_DRAFT_RESET: expected ${show(IDLE)}; got ${show(INITIAL_DRAFT_RESET)}`);
    after(IDLE, [{ type: 'added' }], EXPECT_BLANK, 'added enters expectBlank');
    after(EXPECT_BLANK, [{ type: 'added' }], EXPECT_BLANK, 'added from expectBlank stays expectBlank');
    after(EXPECT_BLANK, [{ type: 'seen', valueInput: '', indexInput: '' }], IDLE, 'seen blank inputs clears back to idle');
    same(IDLE, { type: 'seen', valueInput: '', indexInput: '' }, 'seen blank while idle is a no-op');
    same(IDLE, { type: 'seen', valueInput: '5', indexInput: '2' }, 'seen non-blank while idle is a no-op');
    for (const [valueInput, indexInput] of [['5', ''], ['', '2'], ['5', '2']]) {
      same(EXPECT_BLANK, { type: 'seen', valueInput, indexInput }, `seen (${show(valueInput)}, ${show(indexInput)}) while expectBlank stays expectBlank`);
    }
    after(EXPECT_BLANK, [{ type: 'reset' }], IDLE, 'reset from expectBlank returns idle');
    same(IDLE, { type: 'reset' }, 'reset while idle is a no-op');
  });

  it('draftResetDifference returns null unless expectBlank sees stale value or index input', () => {
    const diff = (w, s) => draftResetDifference(deepFreeze(w), s === null ? null : deepFreeze(s));
    assert.equal(diff(IDLE, null), null, 'idle ignores null editor');
    assert.equal(diff(IDLE, editor({ valueInput: '5', indexInput: '2' })), null, 'idle ignores non-empty inputs');
    assert.equal(diff(EXPECT_BLANK, null), null, 'expectBlank ignores null editor');
    assert.equal(diff(EXPECT_BLANK, editor({ valueInput: '', indexInput: '' })), null, 'expectBlank passes on blank inputs');
    for (const [valueInput, indexInput, stale] of [['5', '', ['5']], ['', '2', ['2']], ['9', '3', ['9', '3']]]) {
      const got = diff(EXPECT_BLANK, editor({ valueInput, indexInput }));
      assert.equal(typeof got, 'string', `draftResetDifference(expectBlank, ${show(valueInput)}, ${show(indexInput)}): expected diagnostic; got ${show(got)}`);
      assert.match(got, /clear(ed)?|blank/i, `draftResetDifference: diagnostic should mention cleared/blank; got ${show(got)}`);
      for (const v of stale) assert.ok(got.includes(v), `draftResetDifference: diagnostic should show stale value ${show(v)}; got ${show(got)}`);
    }
  });
});

describe('driftSpeedEventOf: pure Speed keyboard events on speed stop', () => {
  const openSpeed = deepFreeze({ status: 'open', speed: '1×', lit: '1×' });
  it('returns null off speed stop and maps open, move, choose, and drop keys on speed stop', () => {
    assert.equal(driftSpeedEventOf(KEYS.enter, deepFreeze(on('run')), SPEED_CLOSED), null, 'off speed stop returns null');
    assert.equal(driftSpeedEventOf(KEYS.tab, deepFreeze(on('speed')), SPEED_CLOSED), null, 'Tab on closed speed leaves focus to Tab');
    assert.deepEqual(driftSpeedEventOf(KEYS.enter, deepFreeze(on('speed')), SPEED_CLOSED), { type: 'opened', at: 'chosen' }, 'Enter opens closed speed');
    assert.deepEqual(driftSpeedEventOf(TOOL_KEYS.end, deepFreeze(on('speed')), SPEED_CLOSED), { type: 'opened', at: 'last' }, 'End opens at last');
    assert.deepEqual(driftSpeedEventOf(TOOL_KEYS.home, deepFreeze(on('speed')), SPEED_CLOSED), { type: 'opened', at: 'first' }, 'Home opens at first');
    assert.deepEqual(driftSpeedEventOf(TOOL_KEYS.end, deepFreeze(on('speed')), openSpeed), { type: 'moved', by: 'last' }, 'End moves lit to last');
    assert.deepEqual(driftSpeedEventOf(TOOL_KEYS.home, deepFreeze(on('speed')), openSpeed), { type: 'moved', by: 'first' }, 'Home moves lit to first');
    assert.deepEqual(driftSpeedEventOf(KEYS.enter, deepFreeze(on('speed')), openSpeed), { type: 'chose' }, 'Enter chooses lit speed');
    assert.deepEqual(driftSpeedEventOf(KEYS.escape, deepFreeze(on('speed')), openSpeed), { type: 'dropped' }, 'Escape drops open menu');
    assert.deepEqual(driftSpeedEventOf(KEYS.tab, deepFreeze(on('speed')), openSpeed), { type: 'dropped' }, 'Tab drops open menu');
  });
});

describe('driftKeyEffectOf: Tab and inactive states', () => {
  it('Tab always returns a tabbed focus event with the supplied stops and word "tab"', () => {
    for (const [watch, focus, stops] of [
      [readyWatch(), nowhere(null), READY_STOPS],
      [readyWatch(UNSOLVED_OPS), on('add', true), READY_STOPS],
      [runningWatch(), WRAPPED, RUNNING_STOPS],
      [overWatch(), on('share', true), OVER_STOPS],
    ]) {
      expectEffect(KEYS.tab, watch, focus, stops, editor(), { drift: null, focus: { type: 'tabbed', stops }, words: ['tab'] }, `Tab in ${watch.status} from ${focus.status}`);
    }
  });

  it('non-on focus, null seenEditor while ready, inactive watches, non-action stops, and unknown keys do nothing', () => {
    for (const focus of [DRIFT_AWAY, nowhere(null), nowhere('skip'), WRAPPED]) {
      for (const code of [KEYS.enter, KEYS.space, KEYS.escape]) {
        expectEffect(code, readyWatch(UNSOLVED_OPS), focus, READY_STOPS, editor(), NONE, `focus is ${focus.status}`);
      }
    }
    for (const stop of ['value', 'index', 'add', 'remove:0', 'clear', 'run']) {
      for (const code of [KEYS.enter, KEYS.space]) {
        expectEffect(code, readyWatch(UNSOLVED_OPS), on(stop), READY_STOPS, null, NONE, `seenEditor is null on ${stop}`);
      }
    }
    for (const watch of [AWAY_WATCH, { status: 'loading', arrival: 'a1' }, scoringWatch(), overWatch()]) {
      for (const stop of ['run', 'skip', 'share', 'add', 'clear', 'remove:0', 'value', 'index']) {
        for (const code of [KEYS.enter, KEYS.space]) {
          expectEffect(code, watch, on(stop), OVER_STOPS, editor(), NONE, `watch status ${watch.status} ignores ${stop}`);
        }
      }
    }
    for (const stop of ['goBack', 'home', 'about', 'theme', 'kind', 'drawing:0', 'toolbar', 'slider', 'speed', 'share', 'skip']) {
      for (const code of [KEYS.enter, KEYS.space]) {
        expectEffect(code, readyWatch(UNSOLVED_OPS), on(stop), READY_STOPS, editor(), NONE, `${stop} has no keyboard action while ready`);
      }
    }
    for (const code of [KEYS.escape, KEYS.left, KEYS.right, 0, 65]) {
      for (const [watch, stop] of [[readyWatch(UNSOLVED_OPS), 'value'], [readyWatch(UNSOLVED_OPS), 'add'], [readyWatch(UNSOLVED_OPS), 'run'], [runningWatch(), 'skip']]) {
        expectEffect(code, watch, on(stop), READY_STOPS, editor(), NONE, `key ${code} is unhandled on ${stop}`);
      }
    }
  });
});

describe('driftKeyEffectOf: ready editor, queue, and run controls', () => {
  it('Enter in value or index adds valid drafts using current queue endLength, refuses invalid drafts/queues, and ignores Space', () => {
    const insDraft = editor({ kind: 'insert', valueInput: '7', indexInput: '2' });
    for (const stop of ['value', 'index']) {
      expectEffect(KEYS.enter, readyWatch(), on(stop), READY_STOPS, insDraft, { drift: { type: 'add', op: { kind: 'insert', value: 7, index: 2 } }, focus: null, words: ['add:enterInInput'] }, `Enter in ${stop} adds valid insert`);
      expectEffect(KEYS.space, readyWatch(), on(stop), READY_STOPS, insDraft, NONE, `Space in ${stop} does not submit`);
    }
    expectEffect(KEYS.enter, readyWatch([{ kind: 'insert', value: 9, index: 4 }]), on('index'), READY_STOPS, editor({ kind: 'delete', valueInput: '', indexInput: '4' }), { drift: { type: 'add', op: { kind: 'delete', index: 4 } }, focus: null, words: ['add:enterInInput'] }, 'after 1 insert endLength is 5 so delete(4) is valid');
    for (const [watch, seen, why] of [
      [readyWatch(), editor({ kind: 'delete', valueInput: '', indexInput: '4' }), 'boundary delete(4) on length 4'],
      [readyWatch(FOUR_DELETES), editor({ kind: 'delete', valueInput: '', indexInput: '0' }), 'delete(0) on empty list'],
      [readyWatch(), editor({ kind: 'insert', valueInput: '', indexInput: '0' }), 'blank insert value'],
      [readyWatch(INVALID_OPS), insDraft, 'valid draft while existing queue is invalid'],
    ]) {
      expectEffect(KEYS.enter, watch, on('index'), READY_STOPS, seen, { drift: null, focus: null, words: ['add:refused'] }, `refused: ${why}`);
    }
  });

  it('Enter and Space on add submit valid drafts with add:enter / add:space and never add invalid drafts', () => {
    const delDraft = editor({ kind: 'delete', valueInput: '', indexInput: '1' });
    expectEffect(KEYS.enter, readyWatch(), on('add'), READY_STOPS, delDraft, { drift: { type: 'add', op: { kind: 'delete', index: 1 } }, focus: null, words: ['add:enter'] }, 'Enter on add submits valid delete');
    expectEffect(KEYS.space, readyWatch(), on('add'), READY_STOPS, delDraft, { drift: { type: 'add', op: { kind: 'delete', index: 1 } }, focus: null, words: ['add:space'] }, 'Space on add submits valid delete');
    for (const [watch, seen, why] of [
      [readyWatch(), editor({ kind: 'delete', valueInput: '', indexInput: '4' }), 'invalid delete draft on add'],
      [readyWatch(INVALID_OPS), editor({ kind: 'insert', valueInput: '5', indexInput: '0' }), 'invalid queue on add'],
    ]) {
      for (const code of [KEYS.enter, KEYS.space]) {
        const got = driftKeyEffectOf(code, deepFreeze(watch), deepFreeze(on('add')), deepFreeze(READY_STOPS), deepFreeze(seen));
        assert.equal(got.drift, null, `add with ${why}: drift must be null; got ${show(got)}`);
        assert.equal(got.focus, null, `add with ${why}: focus must be null; got ${show(got)}`);
      }
    }
  });

  it('Enter and Space on remove:<idx> and clear check bounds and non-empty ops', () => {
    const w2 = readyWatch(CHEAP_OPS);
    expectEffect(KEYS.enter, w2, on('remove:0'), READY_STOPS, editor(), { drift: { type: 'remove', index: 0 }, focus: null, words: ['remove:enter'] }, 'Enter removes index 0');
    expectEffect(KEYS.space, w2, on('remove:1'), READY_STOPS, editor(), { drift: { type: 'remove', index: 1 }, focus: null, words: ['remove:space'] }, 'Space removes index 1');
    expectEffect(KEYS.enter, w2, on('remove:2'), READY_STOPS, editor(), NONE, 'remove:2 is out of range for 2 ops');
    expectEffect(KEYS.space, readyWatch(), on('remove:0'), READY_STOPS, editor(), NONE, 'remove:0 is out of range for empty ops');
    expectEffect(KEYS.enter, w2, on('clear'), READY_STOPS, editor(), { drift: { type: 'clear' }, focus: null, words: ['clear:enter'] }, 'Enter clears non-empty queue');
    expectEffect(KEYS.space, w2, on('clear'), READY_STOPS, editor(), { drift: { type: 'clear' }, focus: null, words: ['clear:space'] }, 'Space clears non-empty queue');
    expectEffect(KEYS.enter, readyWatch(), on('clear'), READY_STOPS, editor(), NONE, 'clear on empty queue does nothing');
  });

  it('Enter and Space on run simulate valid non-empty ops and send keyboard focus to skip', () => {
    const cheapSim = simulateDrift(DRIFT_START, DRIFT_TARGET, DRIFT_GOAL, CHEAP_OPS);
    expectEffect(KEYS.enter, readyWatch(CHEAP_OPS), on('run'), READY_STOPS, editor(), { drift: { type: 'run', sim: cheapSim }, focus: { type: 'sent', stop: 'skip', byKey: true }, words: ['run:enter'] }, 'Enter runs valid queue and focuses skip');
    expectEffect(KEYS.space, readyWatch(CHEAP_OPS), on('run'), READY_STOPS, editor(), { drift: { type: 'run', sim: cheapSim }, focus: { type: 'sent', stop: 'skip', byKey: true }, words: ['run:space'] }, 'Space runs valid queue and focuses skip');
    expectEffect(KEYS.enter, readyWatch([]), on('run'), READY_STOPS, editor(), NONE, 'empty queue cannot run');
    expectEffect(KEYS.space, readyWatch(INVALID_OPS), on('run'), READY_STOPS, editor(), NONE, 'invalid queue cannot run');
  });

  it('running state skips on skip (with or without seenEditor) and ignores other stops', () => {
    for (const seen of [null, editor()]) {
      expectEffect(KEYS.enter, runningWatch(), on('skip'), RUNNING_STOPS, seen, { drift: { type: 'skip' }, focus: null, words: ['skip:enter'] }, 'Enter on skip skips run');
      expectEffect(KEYS.space, runningWatch(), on('skip'), RUNNING_STOPS, seen, { drift: { type: 'skip' }, focus: null, words: ['skip:space'] }, 'Space on skip skips run');
    }
    for (const stop of ['run', 'add', 'clear', 'remove:0', 'value', 'index', 'share']) {
      expectEffect(KEYS.enter, runningWatch(), on(stop), RUNNING_STOPS, editor(), NONE, `${stop} does nothing while running`);
    }
  });
});

describe('integration: 3-try keyboard game across driftKeyEffectOf, driftWatchTransition, and driftFocusTransition', () => {
  it('handles input/add/remove focus reset, natural try-0 Skip->Run handoff, skipped tries, and over Share wrap', () => {
    let watch = deepFreeze(driftWatchTransition(driftWatchTransition(AWAY_WATCH, { type: 'arrived', arrival: 'g1' }), { type: 'shown' }));
    let focus = deepFreeze(driftFocusTransition(DRIFT_AWAY, { type: 'arrived' }));
    let seen = editor({ kind: 'insert', valueInput: '5', indexInput: '0' });

    const stopsFor = (w) => {
      const game = w.status === 'running' || w.status === 'scoring' ? 'running' : w.status === 'over' ? 'over' : 'ready';
      const qValid = validateQueue(DRIFT_START.length, w.ops).status === 'valid';
      return driftStopsOf(deepFreeze({
        game, kind: seen.kind, addEnabled: game === 'ready' && qValid, clearEnabled: game === 'ready' && w.ops.length > 0,
        removeCount: game === 'ready' ? w.ops.length : 0, loaded: w.runs > 0, runEnabled: game === 'ready' && w.ops.length > 0 && qValid,
      }));
    };
    const syncStops = () => { focus = deepFreeze(driftFocusTransition(focus, deepFreeze({ type: 'stops', stops: stopsFor(watch) }))); };
    const press = (code) => {
      const got = driftKeyEffectOf(code, watch, focus, deepFreeze(stopsFor(watch)), deepFreeze(seen));
      if (got.drift !== null) watch = deepFreeze(driftWatchTransition(watch, deepFreeze(got.drift)));
      if (got.focus !== null) focus = deepFreeze(driftFocusTransition(focus, deepFreeze(got.focus)));
      syncStops();
      return got;
    };
    const tabTo = (stop) => {
      for (let i = 0; i < 30 && !(focus.status === 'on' && focus.stop === stop); i += 1) press(KEYS.tab);
      assert.deepEqual(focus, on(stop, true), `tabTo(${stop}): expected on(${stop}, true); got ${show(focus)}`);
    };

    // Add by enterInInput, add second op by enterOnAdd, remove index 1 -> focus goes nowhere(remove:1) -> Tab continues to drawing:0.
    tabTo('index');
    press(KEYS.enter);
    assert.equal(watch.ops.length, 1, `enterInInput on index: expected 1 queued op; got ${show(watch.ops)}`);
    tabTo('add');
    press(KEYS.enter);
    assert.equal(watch.ops.length, 2, `enterOnAdd on add: expected 2 queued ops; got ${show(watch.ops)}`);
    tabTo('remove:1');
    press(KEYS.enter);
    assert.equal(watch.ops.length, 1, `enter on remove:1: expected 1 queued op; got ${show(watch.ops)}`);
    assert.deepEqual(focus, nowhere('remove:1'), `removing focused remove:1: expected nowhere('remove:1') preserving tree position; got ${show(focus)}`);
    press(KEYS.tab);
    assert.deepEqual(focus, on('drawing:0', true), `Tab after remove unmount: expected on('drawing:0', true); got ${show(focus)}`);

    // Try 0: Run by enter -> Skip focused -> settles naturally -> Skip hands focus back to Run.
    tabTo('run');
    press(KEYS.enter);
    assert.equal(watch.status, 'running', `try 0 enter on run: expected status 'running'; got ${show(watch.status)}`);
    assert.deepEqual(focus, on('skip', true), `try 0 enter on run: expected focus on('skip', true); got ${show(focus)}`);
    watch = deepFreeze(driftWatchTransition(driftWatchTransition(watch, { type: 'animationDone' }), { type: 'scored' }));
    syncStops();
    assert.equal(watch.status, 'ready', `try 0 natural settle: expected status 'ready'; got ${show(watch.status)}`);
    assert.deepEqual(focus, on('run', true), `try 0 natural settle: expected Skip->Run handoff on('run', true); got ${show(focus)}`);

    // Try 1: Run by space -> skip by enter -> settles -> Skip hands focus back to Run.
    press(KEYS.space);
    assert.equal(watch.status, 'running', `try 1 space on handed-off run: expected 'running'; got ${show(watch.status)}`);
    assert.deepEqual(focus, on('skip', true), `try 1 run by space: expected focus on('skip', true); got ${show(focus)}`);
    press(KEYS.enter);
    assert.equal(watch.skipped, true, `try 1 enter on skip: expected watch.skipped === true; got ${show(watch.skipped)}`);
    watch = deepFreeze(driftWatchTransition(driftWatchTransition(watch, { type: 'animationDone' }), { type: 'scored' }));
    syncStops();
    assert.deepEqual(focus, on('run', true), `try 1 skip settle: expected Skip->Run handoff on('run', true); got ${show(focus)}`);

    // Try 2: Run by enter -> skip by space -> settles to over -> Skip hands focus to Share -> Tab wraps to goBack.
    press(KEYS.enter);
    press(KEYS.space);
    watch = deepFreeze(driftWatchTransition(driftWatchTransition(watch, { type: 'animationDone' }), { type: 'scored' }));
    syncStops();
    assert.equal(watch.status, 'over', `try 2 settle: expected status 'over'; got ${show(watch.status)}`);
    assert.deepEqual(focus, on('share', true), `try 2 settle: expected Skip->Share handoff on('share', true); got ${show(focus)}`);
    press(KEYS.tab);
    assert.deepEqual(focus, WRAPPED, `Tab past share: expected WRAPPED (no help stop); got ${show(focus)}`);
    press(KEYS.tab);
    assert.deepEqual(focus, on('goBack', true), `Tab from WRAPPED: expected on('goBack', true); got ${show(focus)}`);
  });
});
