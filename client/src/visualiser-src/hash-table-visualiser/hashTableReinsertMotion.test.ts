// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { setUpChainingEnvironment } from '@/test/hashChains';
import { resetCanvases, show } from '@/test/hashTableVisualiser';
import { attach, builtOf, COMMAND, describeState, freshEmptyLayout } from '@/test/hashTablePicker';
import {
  bucketCentreX,
  canvasView,
  oracleFor,
  pointerFills,
  pointerTipXs,
  readPartWay,
  restingViewOf,
  shownLayout,
  SWITCHES,
  type Switch,
} from '@/test/hashTableReinsert';

/**
 * How a switch's run moves between its stops, and what it shows before its first (11c in section 28 of
 * docs/structs-compiler.md):
 *
 * - A probed key's pointer fades in under its home bucket, as it does in an Insert of that key on the table built so far.
 *   The pointer the key before it left behind must not slide across from that key's last bucket. Read part of the way
 *   through the step where each key's pointer first appears, beside a real Insert read at the same fractions of its own
 *   step, as reads at the stops can't see this.
 * - Back to the start shows the table as it was opened, before the clear step: the old keys, DEL and chains, in the old
 *   strategy's layout, with the new table's buckets not yet faded in.
 */

setUpChainingEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => setCanvasTheme());

const FRACTIONS = [0.25, 0.5, 0.75];
const homeOf = (key: number) => key % 11;
const ctxOf = (s: Switch) =>
  `${s.from} table ${s.link} (${describeState(s.start)}), session.run('${COMMAND[s.to]}', [])`;

/** For each key: the 0-based stop of its own insert where the pointer is first shown, from the oracle. */
const firstPointerStops = (s: Switch) => {
  const oracle = oracleFor(s.to, s.keys);
  let offset = 1;
  return oracle.inserts.map(({ key, stops }) => {
    const own = stops.findIndex((stop) => stop.view.pointer !== 'hidden');
    const at = { key, own, inSwitch: offset + own, of: stops.length };
    offset += stops.length;
    return at;
  });
};

/**
 * Reads `read` at FRACTIONS of the step where each key's pointer first appears: in a standalone insert of the key on
 * the table built so far (the oracle), and in the switch run. Returns both, key by key.
 */
const readAtFirstPointer = <T>(s: Switch, read: () => T) => {
  const ctx = ctxOf(s);
  const firsts = firstPointerStops(s);
  expect(
    firsts.every((f) => f.own >= 0),
    `test setup: every oracle insert under ${s.to} should show the pointer at some stop, got ${show(firsts)}`
  ).toBe(true);
  const want = firsts.map(({ key, own }, i) => {
    resetCanvases();
    const so = attach(builtOf(s.to, s.keys.slice(0, i)), `oracle for insert(${key})`);
    expect(so.run('insert', [String(key)], false), `oracle insert(${key}): run()`).toBe('');
    const values = FRACTIONS.map((f) => readPartWay(so, own, f, read));
    const home = bucketCentreX(homeOf(key));
    const xs = FRACTIONS.map((f) => readPartWay(so, own, f, pointerTipXs)[0]);
    so.dispose();
    return { values, home, xs };
  });
  resetCanvases();
  const session = attach(s.start, `the ${s.from} table ${s.link}`);
  expect(session.run(COMMAND[s.to], [], false), `${ctx}: run()`).toBe('');
  const { stepCount } = session.getSnapshot();
  const last = firsts[firsts.length - 1];
  expect(
    stepCount,
    `${ctx}: the run should reach stop ${last.inSwitch + 1}, where ${last.key}'s pointer first appears`
  ).toBeGreaterThan(last.inSwitch);
  const got = firsts.map(({ inSwitch }) =>
    FRACTIONS.map((f) => readPartWay(session, inSwitch, f, read))
  );
  session.dispose();
  return firsts.map((first, i) => ({ ...first, index: i, want: want[i], got: got[i] }));
};

const PROBING_SWITCHES = SWITCHES.filter((s) => s.to !== 'chaining');

describe.each(PROBING_SWITCHES)(
  'switching $from table $link to $to: each key’s probe pointer fades in at its home bucket',
  (s) => {
    it('part-way through the step where each key’s pointer first appears, it is where a standalone Insert has it', () => {
      const reads = readAtFirstPointer(s, pointerTipXs);
      reads.forEach(({ key, want }) => {
        expect(
          want.xs,
          `test setup: a standalone insert(${key}) on a ${s.to} table should keep its pointer at home bucket ${homeOf(key)} (x ${want.home}) through the step where it first appears`
        ).toEqual(FRACTIONS.map(() => want.home));
      });
      const problems = reads.flatMap(({ key, own, inSwitch, index, want, got }) =>
        show(got) === show(want.values)
          ? []
          : [
              `key ${key} (${index + 1} of ${s.keys.length}), switch stop ${inSwitch + 1} (its insert's stop ${own + 1}): pointer tip x at ${FRACTIONS.join(', ')} of the step ${show(got)}, want ${show(want.values)} (home bucket ${homeOf(key)} at x ${want.home}, as a standalone insert(${key}) has it)`,
            ]
      );
      expect(
        problems,
        `${ctxOf(s)}: each key's pointer should fade in under its home bucket, not slide there from the bucket the key before it ended on`
      ).toEqual([]);
    });

    it('part-way through the step where each key’s pointer first appears, it has the colour a standalone Insert gives it', () => {
      const reads = readAtFirstPointer(s, pointerFills);
      const problems = reads.flatMap(({ key, own, inSwitch, index, want, got }) =>
        show(got) === show(want.values)
          ? []
          : [
              `key ${key} (${index + 1} of ${s.keys.length}), switch stop ${inSwitch + 1} (its insert's stop ${own + 1}): pointer fill (canvasTheme name) at ${FRACTIONS.join(', ')} of the step ${show(got)}, want ${show(want.values)} (as a standalone insert(${key}) on a freshly drawn table has it)`,
            ]
      );
      expect(
        problems,
        `${ctxOf(s)}: each key's pointer should fade in with the fill a freshly drawn table gives it, not keep the colour the key before it ended with`
      ).toEqual([]);
    });
  }
);

describe.each(SWITCHES)('switching $from table $link to $to, then Back to the start', (s) => {
  it('shows the table as it was opened, before the clear step', () => {
    const ctx = ctxOf(s);
    const layout = freshEmptyLayout(s.from);
    resetCanvases();
    const session = attach(s.start, `the ${s.from} table ${s.link}`);
    expect(session.run(COMMAND[s.to], [], false), `${ctx}: run()`).toBe('');
    session.finish();
    session.rewind();
    expect(session.getSnapshot().step, `${ctx}, finish() then rewind(): at step 0`).toBe(0);
    expect(
      canvasView(),
      `${ctx}, finish() then rewind() (Back to the start): the canvas should show ${describeState(s.start)} as opened, DEL included, at rest; the old table is what step 0 shows`
    ).toEqual(restingViewOf(s.start));
    expect(
      shownLayout(),
      `${ctx}, Back to the start: the shown buckets laid out as a ${s.from} table's (the new layout's buckets not yet faded in)`
    ).toEqual(layout);
    session.dispose();
  });
});
