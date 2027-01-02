// driftFocusWatch.ts: keyboard Tab-stop order, pure focus reducer, focus
// difference check, Tab distance calculation, and end-of-run Tab race handling
// for `linked-list-index-drift` (no `'help'` stop; `remove:<n>` removal resets
// sequential navigation to document start while disabled controls hold their
// place; focused `skip` hands off to `run`, else `share`, preserving `byKey`).
// All inputs are deep-frozen; no-op transitions return the same object.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import { names } from './keyTestKit.mjs';
import { transitionChecks } from './playbackTestKit.mjs';

const {
  DRIFT_AWAY, driftComesAfter, driftFirstAfter, driftFocusDifference,
  driftFocusTransition, driftStopsOf, driftTabAcrossEnd, driftTabsTo, isDriftFocusSeen,
} = await import('./driftFocusWatch.ts');

const { same, after } = transitionChecks('driftFocusTransition', driftFocusTransition);

const HEADER = ['goBack', 'home', 'about', 'theme'];
const READY_EMPTY = [...HEADER, 'kind', 'value', 'index', 'drawing:0', 'toolbar', 'speed'];
const READY_FULL = [...HEADER, 'kind', 'value', 'index', 'add', 'clear', 'remove:0', 'remove:1', 'drawing:0', 'toolbar', 'slider', 'speed', 'run'];
const READY_NO_REMOVES = [...HEADER, 'kind', 'value', 'index', 'add', 'drawing:0', 'toolbar', 'slider', 'speed'];
const AFTER_TRY = [...HEADER, 'kind', 'value', 'index', 'clear', 'remove:0', 'drawing:0', 'toolbar', 'slider', 'speed', 'run'];
const RUNNING = [...HEADER, 'drawing:0', 'toolbar', 'slider', 'speed', 'skip'];
const BETWEEN = [...HEADER, 'drawing:0', 'toolbar', 'slider', 'speed'];
const OVER = [...HEADER, 'drawing:0', 'toolbar', 'slider', 'speed', 'share'];

const nowhere = (from) => ({ status: 'nowhere', from });
const WRAPPED = { status: 'wrapped' };
const on = (stop, byKey) => ({ status: 'on', stop, byKey });
const ARRIVED = { type: 'arrived' };
const LEFT = { type: 'left' };
const tabbed = (stops) => ({ type: 'tabbed', stops });
const sent = (stop, byKey) => ({ type: 'sent', stop, byKey });
const stopsNow = (stops) => ({ type: 'stops', stops });
const seenStop = (stop) => ({ type: 'seen', stop });
const seenAs = (stop, ring = true, label = '') => ({ stop, label, ring });

describe('DRIFT_AWAY', () => {
  it('represents the away status', () => {
    assert.deepEqual(DRIFT_AWAY, { status: 'away' }, `DRIFT_AWAY: expected { status: 'away' }; got ${show(DRIFT_AWAY)}`);
  });
});

describe('driftStopsOf: exact DOM Tab-stop order without a help stop', () => {
  const expectStops = (facts, expected, why) => {
    const got = driftStopsOf(deepFreeze(facts));
    assert.deepEqual(got, expected, `driftStopsOf(${show(facts)}): expected ${show(expected)} because ${why}; got ${show(got)}`);
    assert.equal(got.includes('help'), false, `driftStopsOf(${show(facts)}): linked-list-index-drift has no 'help' stop; got ${show(got)}`);
  };

  it('ready with insert kind includes value and toggles add, clear, remove:<n>, slider, and run independently', () => {
    expectStops(
      { game: 'ready', kind: 'insert', addEnabled: false, clearEnabled: false, removeCount: 0, loaded: false, runEnabled: false },
      READY_EMPTY,
      'initial empty insert builder has no add, clear, remove, slider, or run stops',
    );
    expectStops(
      { game: 'ready', kind: 'insert', addEnabled: true, clearEnabled: false, removeCount: 0, loaded: false, runEnabled: false },
      [...HEADER, 'kind', 'value', 'index', 'add', 'drawing:0', 'toolbar', 'speed'],
      'only addEnabled adds the add stop',
    );
    expectStops(
      { game: 'ready', kind: 'insert', addEnabled: false, clearEnabled: true, removeCount: 1, loaded: false, runEnabled: true },
      [...HEADER, 'kind', 'value', 'index', 'clear', 'remove:0', 'drawing:0', 'toolbar', 'speed', 'run'],
      'clearEnabled, removeCount=1, and runEnabled add clear, remove:0, and run',
    );
    expectStops(
      { game: 'ready', kind: 'insert', addEnabled: true, clearEnabled: true, removeCount: 3, loaded: true, runEnabled: true },
      [...HEADER, 'kind', 'value', 'index', 'add', 'clear', 'remove:0', 'remove:1', 'remove:2', 'drawing:0', 'toolbar', 'slider', 'speed', 'run'],
      'all ready stops appear in exact DOM order with 3 remove stops and slider',
    );
  });

  it('ready with delete kind omits value while keeping kind, index, and the rest', () => {
    expectStops(
      { game: 'ready', kind: 'delete', addEnabled: true, clearEnabled: true, removeCount: 2, loaded: false, runEnabled: true },
      [...HEADER, 'kind', 'index', 'add', 'clear', 'remove:0', 'remove:1', 'drawing:0', 'toolbar', 'speed', 'run'],
      'delete kind hides the value input stop',
    );
    expectStops(
      { game: 'ready', kind: 'delete', addEnabled: false, clearEnabled: false, removeCount: 0, loaded: true, runEnabled: false },
      [...HEADER, 'kind', 'index', 'drawing:0', 'toolbar', 'slider', 'speed'],
      'delete kind with loaded playback includes slider but omits value and disabled buttons',
    );
  });

  it('running omits all builder stops and run, ending with skip', () => {
    expectStops(
      { game: 'running', kind: 'insert', addEnabled: true, clearEnabled: true, removeCount: 3, loaded: true, runEnabled: true },
      RUNNING,
      'builder controls and run are disabled while running; skip is the final stop',
    );
    expectStops(
      { game: 'running', kind: 'delete', addEnabled: false, clearEnabled: false, removeCount: 0, loaded: false, runEnabled: false },
      [...HEADER, 'drawing:0', 'toolbar', 'speed', 'skip'],
      'running with loaded=false omits slider and still ends with skip',
    );
  });

  it('over omits all builder stops, run, and skip, ending with share', () => {
    expectStops(
      { game: 'over', kind: 'insert', addEnabled: true, clearEnabled: true, removeCount: 2, loaded: true, runEnabled: true },
      OVER,
      'over omits builder stops, run, and skip, ending with share',
    );
    expectStops(
      { game: 'over', kind: 'delete', addEnabled: false, clearEnabled: false, removeCount: 0, loaded: false, runEnabled: false },
      [...HEADER, 'drawing:0', 'toolbar', 'speed', 'share'],
      'over with loaded=false omits slider and ends with share',
    );
  });
});

describe('driftComesAfter and driftFirstAfter: fixed DOM group and numeric order', () => {
  const ORDERED = [
    'goBack', 'home', 'about', 'theme', 'kind', 'value', 'index', 'add', 'clear',
    'remove:0', 'remove:1', 'remove:2', 'remove:9', 'remove:10',
    'drawing:0', 'toolbar', 'slider', 'speed', 'run', 'skip', 'share',
  ];

  it('strictly orders every group and compares remove suffixes numerically (remove:10 after remove:2 and remove:9)', () => {
    for (let i = 0; i < ORDERED.length; i += 1) {
      for (let j = 0; j < ORDERED.length; j += 1) {
        const [a, b] = [ORDERED[i], ORDERED[j]];
        const actual = driftComesAfter(a, b);
        assert.equal(actual, i > j, `driftComesAfter(${show(a)}, ${show(b)}): rank ${i} vs ${j} expected ${i > j}; got ${actual}`);
      }
    }
  });

  it('driftFirstAfter handles empty lists, null place, present stops, and missing stops', () => {
    const check = (stops, place, expected, why) => {
      const actual = driftFirstAfter(deepFreeze(stops), place);
      assert.equal(actual, expected, `driftFirstAfter(${show(stops)}, ${show(place)}): expected ${show(expected)} because ${why}; got ${show(actual)}`);
    };
    check([], null, null, 'empty stops returns null for null place');
    check([], 'goBack', null, 'empty stops returns null for any stop');
    check(READY_EMPTY, null, 'goBack', 'null place returns first stop');
    check(READY_EMPTY, 'speed', null, 'last stop has no stop after it');
    check(READY_EMPTY, 'value', 'index', 'index immediately follows value');
    check([...HEADER, 'kind', 'index', 'drawing:0'], 'value', 'index', 'missing value sits between kind and index');
    check(READY_FULL, 'remove:1', 'drawing:0', 'drawing:0 follows last remove stop');
    check(READY_FULL, 'remove:2', 'drawing:0', 'missing remove:2 still sits before drawing:0');
    check(READY_EMPTY, 'slider', 'speed', 'missing slider sits between toolbar and speed');
    check(OVER, 'run', 'share', 'missing run sits before share');
    check(OVER, 'skip', 'share', 'missing skip sits before share');
    check(READY_FULL, 'skip', null, 'nothing in READY_FULL comes after skip');
    check(READY_FULL, 'share', null, 'nothing in READY_FULL comes after share');
  });
});

describe('driftFocusTransition: full status x event matrix and immutability', () => {
  const STATES = {
    away: DRIFT_AWAY, nowhereNull: nowhere(null), nowhereSkip: nowhere('skip'), nowhereAdd: nowhere('add'),
    wrapped: WRAPPED, onRunKey: on('run', true), onRunMouse: on('run', false),
    onSkipKey: on('skip', true), onSkipMouse: on('skip', false),
    onRemove0Key: on('remove:0', true), onRemove1Mouse: on('remove:1', false),
    onAddKey: on('add', true), onShareKey: on('share', true),
  };
  const EVENTS = {
    arrived: ARRIVED, left: LEFT,
    tabReady: tabbed(READY_FULL), tabRunning: tabbed(RUNNING), tabOver: tabbed(OVER), tabNone: tabbed([]),
    sentSkipKey: sent('skip', true), sentSkipMouse: sent('skip', false), sentAddKey: sent('add', true),
    stopsReady: stopsNow(READY_FULL), stopsAfter: stopsNow(AFTER_TRY), stopsRunning: stopsNow(RUNNING),
    stopsOver: stopsNow(OVER), stopsBetween: stopsNow(BETWEEN), stopsNoRemoves: stopsNow(READY_NO_REMOVES),
    seenGoBack: seenStop('goBack'), seenNull: seenStop(null), seenRun: seenStop('run'),
  };
  /** Expected transitions; any omitted (state, event) pair must return the exact same object. */
  const CHANGES = {
    away: { arrived: nowhere(null) },
    nowhereNull: { tabReady: on('goBack', true), tabRunning: on('goBack', true), tabOver: on('goBack', true) },
    nowhereSkip: { tabReady: WRAPPED, tabRunning: WRAPPED, tabOver: on('share', true) },
    nowhereAdd: { tabReady: on('clear', true), tabRunning: on('drawing:0', true), tabOver: on('drawing:0', true) },
    wrapped: { tabReady: on('goBack', true), tabRunning: on('goBack', true), tabOver: on('goBack', true), seenGoBack: on('goBack', true) },
    onRunKey: {
      tabReady: WRAPPED, tabRunning: on('skip', true), tabOver: on('share', true),
      stopsRunning: nowhere('run'), stopsOver: nowhere('run'), stopsBetween: nowhere('run'), stopsNoRemoves: nowhere('run'),
    },
    onRunMouse: {
      tabReady: WRAPPED, tabRunning: on('skip', true), tabOver: on('share', true),
      stopsRunning: nowhere('run'), stopsOver: nowhere('run'), stopsBetween: nowhere('run'), stopsNoRemoves: nowhere('run'),
    },
    onSkipKey: {
      tabReady: WRAPPED, tabRunning: WRAPPED, tabOver: on('share', true),
      stopsReady: on('run', true), stopsAfter: on('run', true), stopsOver: on('share', true),
      stopsBetween: nowhere('skip'), stopsNoRemoves: nowhere('skip'),
    },
    onSkipMouse: {
      tabReady: WRAPPED, tabRunning: WRAPPED, tabOver: on('share', true),
      stopsReady: on('run', false), stopsAfter: on('run', false), stopsOver: on('share', false),
      stopsBetween: nowhere('skip'), stopsNoRemoves: nowhere('skip'),
    },
    onRemove0Key: {
      tabReady: on('remove:1', true), tabRunning: on('drawing:0', true), tabOver: on('drawing:0', true),
      stopsRunning: nowhere('remove:0'), stopsOver: nowhere('remove:0'), stopsBetween: nowhere('remove:0'), stopsNoRemoves: nowhere('remove:0'),
    },
    onRemove1Mouse: {
      tabReady: on('drawing:0', true), tabRunning: on('drawing:0', true), tabOver: on('drawing:0', true),
      stopsAfter: nowhere('remove:1'), stopsRunning: nowhere('remove:1'), stopsOver: nowhere('remove:1'), stopsBetween: nowhere('remove:1'), stopsNoRemoves: nowhere('remove:1'),
    },
    onAddKey: {
      tabReady: on('clear', true), tabRunning: on('drawing:0', true), tabOver: on('drawing:0', true),
      stopsAfter: nowhere('add'), stopsRunning: nowhere('add'), stopsOver: nowhere('add'), stopsBetween: nowhere('add'),
    },
    onShareKey: {
      tabReady: WRAPPED, tabRunning: WRAPPED, tabOver: WRAPPED,
      stopsReady: nowhere('share'), stopsAfter: nowhere('share'), stopsRunning: nowhere('share'),
      stopsBetween: nowhere('share'), stopsNoRemoves: nowhere('share'),
    },
  };
  for (const name of Object.keys(STATES).filter((k) => k !== 'away')) {
    Object.assign(CHANGES[name], { left: DRIFT_AWAY, sentSkipKey: on('skip', true), sentSkipMouse: on('skip', false), sentAddKey: on('add', true) });
    if (name !== 'nowhereNull') CHANGES[name].arrived = nowhere(null);
  }
  delete CHANGES.onSkipKey.sentSkipKey;
  delete CHANGES.onSkipMouse.sentSkipMouse;
  delete CHANGES.onAddKey.sentAddKey;

  for (const [name, state] of Object.entries(STATES)) {
    it(`handles every event from ${name}`, () => {
      for (const [eventName, event] of Object.entries(EVENTS)) {
        const expected = CHANGES[name][eventName];
        if (expected === undefined) same(state, event, `${eventName} is a no-op in ${name}`);
        else after(state, [event], expected, `${eventName} in ${name} matches the contract`);
      }
    });
  }
});

describe('driftFocusTransition: drift-specific stop disappearance and Tab walks', () => {
  it('removing a focused remove:<n> stop preserves its tree position (from: stop -> drawing:0 on next Tab)', () => {
    for (const start of [on('remove:0', true), on('remove:2', false)]) {
      const reset = after(start, [stopsNow(READY_NO_REMOVES)], nowhere(start.stop), `${start.stop} DOM node removed preserves sequential focus origin per HTML §6.6.3`);
      after(reset, [tabbed(READY_NO_REMOVES)], on('drawing:0', true), 'next Tab after remove unmount continues to drawing:0');
    }
  });

  it('disabling a builder control keeps its DOM position (from: stop -> next Tab continues past it)', () => {
    for (const stop of ['kind', 'value', 'index', 'add', 'clear']) {
      const gone = after(on(stop, true), [stopsNow(RUNNING)], nowhere(stop), `disabled ${stop} remains in DOM so nowhere remembers from=${stop}`);
      after(gone, [tabbed(RUNNING)], on('drawing:0', true), `next Tab from nowhere(${stop}) in RUNNING lands on drawing:0`);
    }
  });

  it('skip disappearing prefers run over share when both are listed, and preserves byKey', () => {
    after(on('skip', true), [stopsNow([...AFTER_TRY, 'share'])], on('run', true), 'run wins over share when both exist');
    after(on('skip', false), [stopsNow([...AFTER_TRY, 'share'])], on('run', false), 'mouse byKey=false is preserved on run');
    const between = after(on('skip', true), [stopsNow(BETWEEN)], nowhere('skip'), 'neither run nor share present leaves nowhere(skip)');
    same(between, stopsNow(AFTER_TRY), 'run reappearing later does not revive focus from nowhere(skip)');
  });

  it('walks a full ready cycle in order, wraps past the last stop with no help stop, and returns to goBack', () => {
    let state = after(DRIFT_AWAY, [ARRIVED], nowhere(null), 'arrived starts at nowhere(null)');
    for (const stop of READY_FULL) state = after(state, [tabbed(READY_FULL)], on(stop, true), `Tab visits ${stop} in DOM order`);
    state = after(state, [tabbed(READY_FULL)], WRAPPED, 'Tab past run wraps immediately (no help stop)');
    after(state, [tabbed(READY_FULL)], on('goBack', true), 'Tab from wrapped goes to goBack');
    after(state, [seenStop('goBack')], on('goBack', true), 'seen(goBack) from wrapped promotes to on(goBack, true)');
  });
});

describe('driftFocusDifference and isDriftFocusSeen', () => {
  const expectMatch = (watch, seen, why) => {
    const got = driftFocusDifference(deepFreeze(watch), deepFreeze(seen));
    assert.equal(got, null, `driftFocusDifference(${show(watch)}, ${show(seen)}): expected null because ${why}; got ${show(got)}`);
  };
  const expectDiff = (watch, seen, why, ...mustName) => {
    const got = driftFocusDifference(deepFreeze(watch), deepFreeze(seen));
    assert.equal(typeof got, 'string', `driftFocusDifference(${show(watch)}, ${show(seen)}): expected diagnostic string because ${why}; got ${show(got)}`);
    assert.ok(got.length > 0, `driftFocusDifference(${show(watch)}, ${show(seen)}): diagnostic must be non-empty`);
    for (const token of mustName) assert.ok(names(got, token), `driftFocusDifference(${show(watch)}, ${show(seen)}): diagnostic should mention ${show(token)}; got ${show(got)}`);
    return got;
  };

  it('matches valid states across away, nowhere, wrapped, and on', () => {
    for (const seen of [seenAs(null, false), seenAs('run', true), seenAs('other', false, 'Menu')]) expectMatch(DRIFT_AWAY, seen, 'away ignores page focus');
    expectMatch(nowhere(null), seenAs(null, false), 'nowhere(null) expects nothing focused');
    expectMatch(nowhere('add'), seenAs(null, false), 'nowhere(add) expects nothing focused');
    expectMatch(WRAPPED, seenAs(null, false), 'wrapped allows nothing focused');
    expectMatch(WRAPPED, seenAs('goBack', true), 'wrapped allows goBack already focused');
    expectMatch(on('remove:0', true), seenAs('remove:0', true), 'keyboard focus on remove:0 with ring');
    expectMatch(on('add', false), seenAs('add', false), 'mouse focus on add does not require a ring');
    expectMatch(on('add', false), seenAs('add', true), 'mouse focus on add allows a ring');
  });

  it('reports mismatches for wrong stop, unexpected focus, other element label, and missing keyboard ring', () => {
    expectDiff(nowhere(null), seenAs('kind', true), 'nowhere forbids focused kind', 'kind');
    const otherNowhere = expectDiff(nowhere('skip'), seenAs('other', false, 'Score card'), 'nowhere forbids non-stop focus');
    assert.ok(otherNowhere.includes('Score card'), `expected label "Score card" in diagnostic; got ${show(otherNowhere)}`);
    expectDiff(WRAPPED, seenAs('home', true), 'wrapped only allows null or goBack', 'home');
    expectDiff(WRAPPED, seenAs('share', true), 'wrapped rejects share', 'share');
    expectDiff(on('skip', true), seenAs('run', true), 'expected skip but saw run', 'skip', 'run');
    expectDiff(on('run', true), seenAs(null, false), 'expected run but saw nothing', 'run');
    const otherOn = expectDiff(on('speed', true), seenAs('other', true, 'Speed 5x'), 'expected speed but saw other', 'speed');
    assert.ok(otherOn.includes('Speed 5x'), `expected label "Speed 5x" in diagnostic; got ${show(otherOn)}`);
    expectDiff(on('clear', true), seenAs('clear', false), 'keyboard focus on clear without ring fails', 'clear');
  });

  it('requires inView for keyboard-focused stops only (defaulting to true when omitted)', () => {
    const offscreen = expectDiff(
      on('kind', true),
      { stop: 'kind', label: 'Operation', ring: true, inView: false },
      'keyboard focus outside viewport must fail',
      'kind',
    );
    assert.match(
      offscreen,
      /viewport|outside|off-?screen/i,
      `driftFocusDifference(on('kind', true), inView=false): diagnostic should mention viewport/outside/off-screen; got ${show(offscreen)}`,
    );
    expectMatch(
      on('kind', true),
      { stop: 'kind', label: 'Operation', ring: true, inView: true },
      'keyboard focus with ring and inView=true matches',
    );
    expectMatch(
      on('kind', false),
      { stop: 'kind', label: 'Operation', ring: false, inView: false },
      'mouse focus does not require ring or inView',
    );
  });

  it('isDriftFocusSeen is true only when status is on and stops match', () => {
    for (const [watch, seen, expected, why] of [
      [on('add', true), 'add', true, 'matching stop by key'],
      [on('add', false), 'add', true, 'matching stop by mouse'],
      [on('add', true), 'clear', false, 'different stop'],
      [on('add', true), 'other', false, 'other is not a matching stop'],
      [on('add', true), null, false, 'null is not a matching stop'],
      [DRIFT_AWAY, null, false, 'away is never seen'],
      [nowhere(null), null, false, 'nowhere is never seen'],
      [WRAPPED, 'goBack', false, 'wrapped is not on goBack'],
    ]) {
      const actual = isDriftFocusSeen(deepFreeze(watch), seen);
      assert.equal(actual, expected, `isDriftFocusSeen(${show(watch)}, ${show(seen)}): expected ${expected} because ${why}; got ${actual}`);
    }
  });
});

describe('driftTabsTo: exact Tab press counts including wrap-around', () => {
  const expectTabs = (focus, target, stops, expected, why) => {
    const got = driftTabsTo(deepFreeze(focus), target, deepFreeze(stops));
    assert.equal(got, expected, `driftTabsTo(${show(focus)}, ${show(target)}, stops): expected ${show(expected)} because ${why}; got ${show(got)}`);
  };

  it('returns null when away or target is absent, and 0 when already on target', () => {
    expectTabs(DRIFT_AWAY, 'goBack', READY_FULL, null, 'away cannot tab');
    expectTabs(on('goBack', true), 'skip', READY_FULL, null, 'skip is not in READY_FULL');
    expectTabs(nowhere(null), 'value', RUNNING, null, 'value is not in RUNNING');
    expectTabs(WRAPPED, 'slider', READY_EMPTY, null, 'slider is not in READY_EMPTY');
    expectTabs(on('run', true), 'run', READY_FULL, 0, 'already on run by key');
    expectTabs(on('remove:0', false), 'remove:0', READY_FULL, 0, 'already on remove:0 by mouse');
  });

  it('counts forward, from nowhere/wrapped, and across a wrap past the last stop', () => {
    expectTabs(nowhere(null), 'goBack', READY_FULL, 1, 'first stop from arrival');
    expectTabs(nowhere(null), 'run', READY_FULL, READY_FULL.length, 'run is last stop in READY_FULL');
    expectTabs(WRAPPED, 'kind', READY_FULL, 5, 'kind is 5th stop from wrapped');
    expectTabs(on('theme', true), 'add', READY_FULL, 4, 'kind, value, index, add');
    expectTabs(on('run', true), 'goBack', READY_FULL, 2, 'wrap past run, then goBack');
    expectTabs(on('speed', true), 'theme', RUNNING, 6, 'skip, wrap, goBack, home, about, theme');
    expectTabs(nowhere('add'), 'kind', READY_FULL, 14, 'clear..run (8) + wrap (1) + goBack..kind (5) = 14');
  });

  it('matches step-by-step driftFocusTransition simulation for every start and target across stop lists', () => {
    for (const stops of [READY_EMPTY, READY_FULL, RUNNING, OVER]) {
      const starts = [nowhere(null), nowhere('add'), nowhere('skip'), WRAPPED, ...stops.map((s) => on(s, true))];
      for (const start of starts) {
        for (const target of stops) {
          const count = driftTabsTo(deepFreeze(start), target, deepFreeze(stops));
          assert.equal(typeof count, 'number', `driftTabsTo(${show(start)}, ${show(target)}, ${show(stops)}): expected number; got ${show(count)}`);
          let cur = deepFreeze(start);
          for (let step = 0; step < count; step += 1) {
            assert.equal(cur.status === 'on' && cur.stop === target, false, `driftTabsTo(${show(start)}, ${show(target)}): landed early at step ${step} before count ${count}`);
            cur = deepFreeze(driftFocusTransition(cur, deepFreeze(tabbed(stops))));
          }
          assert.equal(cur.status === 'on' && cur.stop === target, true, `driftTabsTo(${show(start)}, ${show(target)}): after ${count} Tabs expected on(${target}); got ${show(cur)}`);
        }
      }
    }
  });
});

describe('driftTabAcrossEnd: Tab racing with end-of-run stop updates', () => {
  const across = (state, before, now, seen) =>
    driftTabAcrossEnd(deepFreeze(state), deepFreeze(before), deepFreeze(now), deepFreeze(seen));

  it('accepts Tab before end (before stops) or end before Tab (now stops) from theme', () => {
    assert.deepEqual(across(on('theme', true), RUNNING, AFTER_TRY, seenAs('drawing:0')), on('drawing:0', true), 'Tab before end from theme skips disabled builder and lands on drawing:0');
    assert.deepEqual(across(on('theme', true), RUNNING, AFTER_TRY, seenAs('kind')), on('kind', true), 'end before Tab from theme enables builder and lands on kind');
  });

  it('handles speed -> run/share handoff, moment-between wrap, late ring, and fallback to before result', () => {
    assert.deepEqual(across(on('speed', true), RUNNING, AFTER_TRY, seenAs('run')), on('run', true), 'from speed with run seen resolves to on(run, true)');
    assert.deepEqual(across(on('speed', true), RUNNING, OVER, seenAs('share')), on('share', true), 'from speed on final try with share seen resolves to on(share, true)');
    assert.deepEqual(across(on('speed', true), RUNNING, AFTER_TRY, seenAs(null, false)), WRAPPED, 'from speed during moment between wraps because no help stop exists');
    assert.deepEqual(across(on('speed', true), RUNNING, OVER, seenAs('goBack')), WRAPPED, 'from speed during moment between on final try matches wrapped when goBack is already focused');
    const lateRing = across(on('speed', true), RUNNING, AFTER_TRY, seenAs('run', false));
    assert.deepEqual(lateRing, on('run', true), 'matches by stop even when focus ring has not painted yet');
    assert.notEqual(driftFocusDifference(deepFreeze(lateRing), deepFreeze(seenAs('run', false))), null, 'late ring still fails driftFocusDifference until the ring shows');
    const offscreenKind = across(on('theme', true), RUNNING, AFTER_TRY, { stop: 'kind', label: 'Operation', ring: true, inView: false });
    assert.deepEqual(offscreenKind, on('kind', true), 'matches kind even while temporarily outside viewport instead of falling back to drawing:0');
    assert.notEqual(driftFocusDifference(deepFreeze(offscreenKind), deepFreeze({ stop: 'kind', label: 'Operation', ring: true, inView: false })), null, 'off-screen kind still fails driftFocusDifference until scrolled into view');
    for (const unexpected of [seenAs('toolbar'), seenAs('goBack'), seenAs(null, false), seenAs('other', true, 'X')]) {
      assert.deepEqual(across(on('theme', true), RUNNING, AFTER_TRY, unexpected), on('drawing:0', true), `unexpected seen ${show(unexpected)} from theme falls back to before-stops result on(drawing:0, true)`);
    }
    assert.deepEqual(across(on('speed', true), RUNNING, AFTER_TRY, seenAs('toolbar')), on('run', true), 'unexpected seen toolbar from speed falls back to before-stops result on(run, true)');
    assert.deepEqual(across(on('skip', true), RUNNING, AFTER_TRY, seenAs(null, false)), WRAPPED, 'from skip across end wraps consistently');
  });
});
