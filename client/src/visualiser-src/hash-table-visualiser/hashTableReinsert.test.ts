// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { setUpChainingEnvironment } from '@/test/hashChains';
import { resetCanvases, show } from '@/test/hashTableVisualiser';
import {
  attach,
  builtOf,
  COMMAND,
  describeState,
  emptyOf,
  keysIn,
  STRATEGIES,
  withDel,
} from '@/test/hashTablePicker';
import {
  canvasView,
  describeStop,
  NAME,
  oracleFor,
  readStops,
  restingViewOf,
  shownLayout,
  SWITCHES,
  type Oracle,
  type Stop,
  type Switch,
} from '@/test/hashTableReinsert';

/**
 * A switch on a table with keys (11c in section 28 of docs/structs-compiler.md) is one run, narrated "Switch to …". Its
 * code panel shows the new strategy's insert, and its state is the new table from the moment it starts. Its stops:
 *
 * 1. Clear: the old keys, DEL marks and chain nodes gone, an empty table of the new strategy shown (a row for probing,
 *    a column for chaining). No code line lit.
 * 2. One insert per key, in bucket order (each chain from its first node): exactly the stops an Insert of that key plays
 *    on the table built so far under the new strategy, with the same code lines and the same drawing at each stop.
 * 3. Settle: highlights, pointers and the wrap arc at rest, showing the final table. The last insert's code line
 *    stays lit.
 *
 * What step 2 should show is read from the session itself: for each key, a table of the new strategy with the keys
 * before it, then a real `run('insert', [key])`, stop by stop. The table after each switch is worked by hand. An empty
 * table's switch is in hashTableSwitch.test.ts, and what moves between the stops in hashTableReinsertMotion.test.ts.
 */

setUpChainingEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => setCanvasTheme());

const arrow = (s: Switch) => `${s.from} ${s.link} → ${s.to}`;

/** Starts the switch, paused at its start, as the picker does but without playing. Returns the session and run(). */
const startSwitch = (s: Switch) => {
  const session = attach(s.start, `the ${s.from} table ${s.link}`);
  const returned = session.run(COMMAND[s.to], [], false);
  return { session, returned };
};

/** Fails with a plain message when the switch made no run of its own (so no stop can be read). */
const expectStops = (
  session: ReturnType<typeof startSwitch>['session'],
  ctx: string,
  atLeast: number
) => {
  const { stepCount } = session.getSnapshot();
  expect(
    stepCount,
    `${ctx}: the switch should be one run with a clear stop, the inserts' stops and a settle stop; getSnapshot().stepCount`
  ).toBeGreaterThanOrEqual(atLeast);
};

/** The oracle's stops one after the other, each labelled with its key. */
const oracleStops = (oracle: Oracle) =>
  oracle.inserts.flatMap(({ key, stops }) =>
    stops.map((stop, i) => ({ key, at: `insert(${key}) stop ${i + 1} of ${stops.length}`, stop }))
  );

const runText = (stops: Stop[]) => stops.map(describeStop).join('\n  ');

describe.each(SWITCHES)(
  'switching $from table $link to $to re-inserts its keys as one run',
  (s) => {
    const ctx = `${s.from} table ${s.link} (${describeState(s.start)}), session.run('${COMMAND[s.to]}', [])`;

    it('the hand-worked table is the one the rules give for the keys in bucket order', () => {
      expect(
        builtOf(s.to, s.keys),
        `test setup: an empty ${s.to} table with ${show(s.keys)} inserted should be the hand-worked table (${s.why})`
      ).toEqual(s.after);
    });

    it('run() returns "", and the state is the new table as soon as the run starts', () => {
      const { session, returned } = startSwitch(s);
      expect(returned, `${ctx}: run() should return '' (the keys fit)`).toBe('');
      expect(
        session.state,
        `${ctx}, before the run plays: session.state should already be the ${s.to} table (${s.why}), got ${describeState(session.state)}`
      ).toEqual(s.after);
      expect(
        [...session.data].sort((a, b) => a - b),
        `${ctx}: session.data holds the same keys`
      ).toEqual([...s.keys].sort((a, b) => a - b));
      expect(
        session.getSnapshot().lastRun,
        `${ctx}: getSnapshot().lastRun names the switch, so the narration reads "Switch to ${NAME[s.to]}"`
      ).toMatchObject({ command: COMMAND[s.to], args: [] });
      session.dispose();
    });

    it(`the code panel shows ${s.to}'s insert code`, () => {
      const oracle = oracleFor(s.to, s.keys);
      const { session } = startSwitch(s);
      expect(
        session.getSnapshot().code,
        `${ctx}: getSnapshot().code should be the code an Insert shows on a ${s.to} table`
      ).toEqual(oracle.code);
      session.dispose();
    });

    it('its stops are a clear stop, each key’s insert stops with their code lines, then a settle stop', () => {
      const oracle = oracleFor(s.to, s.keys);
      const want = oracleStops(oracle);
      const { session } = startSwitch(s);
      const stops = readStops(session);
      const run = `${ctx}, each stop (seekToStep(1…${stops.length})):\n  ${runText(stops)}\n`;
      expect(
        stops.length,
        `${run}stepCount should be 1 (clear) + ${want.length} (the inserts of ${show(s.keys)}: ${oracle.inserts.map((i) => i.stops.length).join(' + ')}) + 1 (settle)`
      ).toBe(want.length + 2);
      expect(
        stops.map((stop) => stop.line),
        `${run}the code line at each stop: none at the clear stop, each insert's own lines (${want.map((w) => `${w.at}: ${w.stop.line}`).join(', ')}), then at the settle stop the last insert's last line again (${want[want.length - 1]?.stop.line}), kept lit`
      ).toEqual([null, ...want.map((w) => w.stop.line), want[want.length - 1]?.stop.line ?? null]);
      session.dispose();
    });

    it('the clear stop shows an empty table of the new strategy', () => {
      const oracle = oracleFor(s.to, s.keys);
      const { session } = startSwitch(s);
      expectStops(session, ctx, 3);
      session.seekToStep(1);
      expect(
        canvasView(),
        `${ctx}, stop 1 (clear): the old keys, DEL marks and chain nodes gone, nothing lit, no pointer, curr or prev`
      ).toEqual(restingViewOf(emptyOf(s.to)));
      expect(
        shownLayout(),
        `${ctx}, stop 1 (clear): the shown buckets laid out as a fresh empty ${s.to} table's (a ${s.to === 'chaining' ? 'column' : 'row'})`
      ).toEqual(oracle.layout);
      expect(session.getSnapshot().line, `${ctx}, stop 1 (clear): no code line lit`).toBe(null);
      session.dispose();
    });

    it('each insert stop shows the keys, chains, pointer, curr and prev an Insert of that key shows', () => {
      const oracle = oracleFor(s.to, s.keys);
      const want = oracleStops(oracle);
      const { session } = startSwitch(s);
      const stops = readStops(session);
      const noLit = (view: Stop['view']) =>
        Object.fromEntries(Object.entries(view).filter(([key]) => key !== 'lit'));
      const problems = want.flatMap((w, i) => {
        const got = stops[i + 1];
        if (!got)
          return [`${w.at} (switch stop ${i + 2}): missing; the run has ${stops.length} stops`];
        return show(noLit(got.view)) === show(noLit(w.stop.view))
          ? []
          : [
              `${w.at} (switch stop ${i + 2}):\n    want ${describeStop(w.stop, i + 1)}\n    got  ${describeStop(got, i + 1)}`,
            ];
      });
      expect(
        problems,
        `${ctx}: at each insert stop the canvas should show what a real Insert of that key shows on the ${s.to} table built so far (bucket keys, chains, the probe pointer, curr, prev, the wrap arc); the run's stops:\n  ${runText(stops)}\n`
      ).toEqual([]);
      session.dispose();
    });

    it('each insert stop lights the buckets an Insert of that key lights, and no bucket an earlier key left lit', () => {
      const oracle = oracleFor(s.to, s.keys);
      const want = oracleStops(oracle);
      const { session } = startSwitch(s);
      const stops = readStops(session);
      const problems = want.flatMap((w, i) => {
        const got = stops[i + 1];
        if (!got) return [`${w.at} (switch stop ${i + 2}): missing`];
        return show(got.view.lit) === show(w.stop.view.lit)
          ? []
          : [
              `${w.at} (switch stop ${i + 2}): lit ${show(got.view.lit)}, want ${show(w.stop.view.lit)}`,
            ];
      });
      expect(
        problems,
        `${ctx}: the buckets lit at each insert stop, as { bucket: canvasTheme role }, should be the real Insert's on the table built so far (which starts with nothing lit)`
      ).toEqual([]);
      session.dispose();
    });

    it('the settle stop, and the end of the run, show the new table at rest', () => {
      const oracle = oracleFor(s.to, s.keys);
      const { session } = startSwitch(s);
      expectStops(session, ctx, 3);
      const { stepCount } = session.getSnapshot();
      session.seekToStep(stepCount);
      expect(
        canvasView(),
        `${ctx}, the last stop (settle, ${stepCount} of ${stepCount}): ${describeState(s.after)} with nothing lit, no pointer, curr, prev or wrap arc`
      ).toEqual(restingViewOf(s.after));
      const lastLine = oracleStops(oracle).at(-1)?.stop.line ?? null;
      expect(
        session.getSnapshot().line,
        `${ctx}, the settle stop: the last insert's last code line (${lastLine}, from a real insert(${s.keys.at(-1)})) stays lit`
      ).toBe(lastLine);
      session.finish();
      expect(
        canvasView(),
        `${ctx}, finish(): the canvas shows ${describeState(s.after)} at rest`
      ).toEqual(restingViewOf(s.after));
      expect(shownLayout(), `${ctx}, finish(): the buckets laid out as a ${s.to} table's`).toEqual(
        oracle.layout
      );
      expect(session.state, `${ctx}, finish(): session.state`).toEqual(s.after);
      session.dispose();
    });
  }
);

describe('a switch to the strategy the table already has re-inserts its keys, dropping DEL marks', () => {
  it.each(STRATEGIES)('%s table with 11 deleted, switched to the same strategy', (strategy) => {
    const start = withDel(strategy);
    const keys = keysIn(start);
    const want = builtOf(strategy, keys);
    const ctx = `${strategy} table ${describeState(start)}, session.run('${COMMAND[strategy]}', [])`;
    const oracle = oracleFor(strategy, keys);
    const inserts = oracle.inserts.reduce((sum, i) => sum + i.stops.length, 0);
    const session = attach(start, `a ${strategy} table with a deleted key`);
    expect(session.run(COMMAND[strategy], [], false), `${ctx}: run() should return ''`).toBe('');
    expect(
      session.state,
      `${ctx}: the keys ${show(keys)} re-inserted in bucket order with no DEL, got ${describeState(session.state)}`
    ).toEqual(want);
    expect(
      session.getSnapshot().stepCount,
      `${ctx}: a clear stop, the ${inserts} stops of inserting ${show(keys)}, and a settle stop`
    ).toBe(inserts + 2);
    session.finish();
    expect(
      canvasView(),
      `${ctx}, finish(): the canvas shows ${describeState(want)} at rest, no DEL`
    ).toEqual(restingViewOf(want));
    session.dispose();
  });
});

describe('a theme switch in the middle of a switch run returns to the same stop', () => {
  it.each([SWITCHES[0], SWITCHES[1]])('$from table $link → $to, retheme(dark) at stop 4', (s) => {
    const { session } = startSwitch(s);
    const ctx = `${arrow(s)}, paused at stop 4, then retheme(dark)`;
    expectStops(session, ctx, 6);
    session.seekToStep(4);
    const before = session.getSnapshot();
    const view = canvasView();
    session.retheme(canvasThemes.dark);
    const after = session.getSnapshot();
    expect(
      {
        lastRun: after.lastRun,
        step: after.step,
        stepCount: after.stepCount,
        playback: after.playback,
        line: after.line,
        code: after.code,
      },
      `${ctx}: the same run, paused at the same stop, with the same code line`
    ).toEqual({
      lastRun: before.lastRun,
      step: before.step,
      stepCount: before.stepCount,
      playback: before.playback,
      line: before.line,
      code: before.code,
    });
    expect(after.progress, `${ctx}: progress`).toBeCloseTo(before.progress, 6);
    expect(
      canvasView(),
      `${ctx}: the canvas shows the same keys, chains, pointer, markers and lit buckets (roles read in the dark theme)`
    ).toEqual(view);
    expect(session.state, `${ctx}: session.state is still the new table`).toEqual(s.after);
    session.finish();
    expect(canvasView(), `${ctx}, then finish(): ${describeState(s.after)} at rest`).toEqual(
      restingViewOf(s.after)
    );
    session.dispose();
  });
});
