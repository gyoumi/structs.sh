import { test, expect } from '../support/test';
import { describeSlots } from '../support/hash-table-page';
import { FINISHED, shape, table } from '../support/hash-table-checks';
import { describeChains, markerUnder, type ChainedTableSnapshot } from '../support/hash-table-chaining-page';
import {
  chainedTable,
  describeRun,
  EMPTY_LINK,
  HashTableByStrategy,
  LAYOUT_OF,
  probeSequence,
  rebuildProblems,
  drawnKeyChangesDuring,
  HashTableStrategyPicker,
  STRATEGY_NAMES,
  type Strategy,
} from '../support/hash-table-strategy';
import { watchPageErrors } from '../support/page-errors';
import { StagePlayback, VisualiserStageView, WIDE } from '../support/stage-playback';

/**
 * Switching the collision strategy at /visualiser/hash-tables with the header's "Collision strategy" picker
 * (11c in section 28 of docs/structs-compiler.md). Choosing another strategy re-inserts the table's keys
 * under it as one animated run, narrated "Switch to quadratic probing" (and so on), in bucket order: bucket 0 to 10,
 * and for chaining each chain from its start. Tombstones (DEL) don't carry over. A switch that can't fit every key
 * changes nothing, and the Operations panel's error line names the first key in bucket order that didn't fit.
 *
 * Every placement below is worked by hand from the strategies' formulas, with 11 buckets: h(k) = k % 11; linear probes
 * h + i; quadratic probes h + i² (offsets 0, 1, 4, 9, 5, 3, 3, 5, 9, 4, 1); double hashing probes h + i·h₂(k) with
 * h₂(k) = 7 − k % 7; chaining appends to the end of chain h(k). Each re-insert test also checks the hand-worked table
 * against an oracle that already works: an empty table of the new strategy with the same keys inserted one by one, in
 * bucket order, through the Operations panel. So the table after a switch is the table that link-and-insert builds.
 *
 * Tables used here (share links: `s`, `q`, `d` then two characters per bucket, `--` empty and `xx` DEL; `c` then the
 * 11 chains joined by `-`, two digits per key):
 * - LINEAR, s211223xx34----------10: 21 in 0 (home 10, wrapped), 12 in 1, 23 in 2, DEL in 3, 34 in 4, 10 in 10. Its
 *   bucket order is 21, 12, 23, 34, 10, so 21 is re-inserted before 10 although 10 is in 21's home bucket.
 * - CHAINED, c001122----------1021: 0 → 11 → 22 in bucket 0, 10 → 21 in bucket 10. Bucket order 0, 11, 22, 10, 21.
 * - QUADRATIC, q0011--03xx--------33--: 0 in 0, 11 in 1, 3 in 3, DEL in 4, 33 in 9 (probed 0, 1, 4, 9).
 * - PACKED, s00112233445566--------: 0, 11, 22, 33, 44, 55, 66 (all home 0) in buckets 0 to 6, under linear probing.
 * - TWELVE, c00112233-0112----051627-----985410: 12 keys, 0 → 11 → 22 → 33 in 0, 1 → 12 in 1, 5 → 16 → 27 in 5 and
 *   98 → 54 → 10 in 10. Its 12th key in bucket order is 10: not the largest key (98), nor the first of its chain.
 */

const LINEAR = 's211223xx34----------10';
const CHAINED = 'c001122----------1021';
const QUADRATIC = 'q0011--03xx--------33--';
const PACKED = 's00112233445566--------';
const TWELVE = 'c00112233-0112----051627-----985410';

const LINEAR_OPENED = table({ 0: 21, 1: 12, 2: 23, 3: 'DEL', 4: 34, 10: 10 });
const CHAINED_OPENED = chainedTable({ 0: [0, 11, 22], 10: [10, 21] });
const TWELVE_OPENED = chainedTable({ 0: [0, 11, 22, 33], 1: [1, 12], 5: [5, 16, 27], 10: [98, 54, 10] });

const name = (strategy: Strategy) => STRATEGY_NAMES[strategy].toLowerCase();
const switchTitle = (strategy: Strategy) => `Switch to ${name(strategy)}`;
const pathOf = async (link: Promise<string>) => new URL(await link).pathname;
const show = (value: unknown) => JSON.stringify(value);

interface Switch {
  from: Strategy;
  link: string;
  opened: string;
  /** The keys in bucket order, DEL left out. */
  keys: number[];
  to: Strategy;
  /** The table after the switch, as `HashTableByStrategy.table` writes it. */
  after: string;
  /** The share segment Copy link gives for `after`. */
  copied: string;
  why: string;
}

const SWITCHES: Switch[] = [
  {
    from: 'linear',
    link: LINEAR,
    opened: LINEAR_OPENED,
    keys: [21, 12, 23, 34, 10],
    to: 'quadratic',
    after: table({ 0: 10, 1: 12, 2: 23, 5: 34, 10: 21 }),
    copied: 'q101223----34--------21',
    why: '21 → 10; 12 → 1; 23: 1 full, 1+1 → 2; 34: 1, 2 full, 1+4 → 5; 10: 10 full, 10+1 wraps to 0. The DEL in bucket 3 is gone',
  },
  {
    from: 'linear',
    link: LINEAR,
    opened: LINEAR_OPENED,
    keys: [21, 12, 23, 34, 10],
    to: 'chaining',
    after: chainedTable({ 1: [12, 23, 34], 10: [21, 10] }),
    copied: 'c-122334---------2110',
    why: '12, 23 and 34 appended to chain 1; 21 (from bucket 0) appended to chain 10 before 10 (from bucket 10). No DEL in a chained table',
  },
  {
    from: 'chaining',
    link: CHAINED,
    opened: CHAINED_OPENED,
    keys: [0, 11, 22, 10, 21],
    to: 'double',
    after: table({ 0: 0, 2: 21, 3: 11, 6: 22, 10: 10 }),
    copied: 'd00--2111----22------10',
    why: '0 → 0; 11 (h₂ 3): 0 full → 3; 22 (h₂ 6): 0 full → 6; 10 → 10; 21 (h₂ 7): 10 full, 17 % 11 = 6 full, 24 % 11 = 2',
  },
  {
    from: 'quadratic',
    link: QUADRATIC,
    opened: table({ 0: 0, 1: 11, 3: 3, 4: 'DEL', 9: 33 }),
    keys: [0, 11, 3, 33],
    to: 'linear',
    after: table({ 0: 0, 1: 11, 2: 33, 3: 3 }),
    copied: 's00113303--------------',
    why: '0 → 0; 11: 0 full → 1; 3 → 3; 33: 0, 1 full → 2. The DEL in bucket 4 is gone',
  },
];

const arrow = (s: { from: Strategy; to: Strategy }) => `${name(s.from)} → ${name(s.to)}`;

interface Refusal {
  from: Strategy;
  link: string;
  opened: string;
  to: Strategy;
  key: number;
  why: string;
}

const REFUSALS: Refusal[] = [
  {
    from: 'linear',
    link: PACKED,
    opened: table({ 0: 0, 1: 11, 2: 22, 3: 33, 4: 44, 5: 55, 6: 66 }),
    to: 'quadratic',
    key: 66,
    why: 'quadratic probing from bucket 0 reaches only 0, 1, 4, 9, 5, 3; 0 to 55 fill them (as in the probing spec\'s q0011--552244------33--), so 66, the 7th key, has nowhere to go',
  },
  {
    from: 'chaining',
    link: TWELVE,
    opened: TWELVE_OPENED,
    to: 'linear',
    key: 10,
    why: 'linear probing fits any 11 keys in 11 buckets, so the first 11 in bucket order fit and the 12th, 10 (bucket 10\'s last), doesn\'t',
  },
  {
    from: 'chaining',
    link: TWELVE,
    opened: TWELVE_OPENED,
    to: 'double',
    key: 10,
    why: 'every step h₂ from 1 to 7 reaches all 11 buckets, so the first 11 keys in bucket order fit and the 12th, 10 (bucket 10\'s last), doesn\'t',
  },
];

/** The error line for a switch that would lose a key. */
const refusedMessage = (r: Refusal) => `${r.key} doesn't fit under ${name(r.to)}, so the table stays on ${name(r.from)}.`;
/** Typographic and straight apostrophes count as the same character. */
const straight = (text: string) => text.replace(/’/g, "'");

/** What a user compares in a chained table across a theme switch: the chains, markers, lit buckets, C line and narration. */
const chainShape = (state: ChainedTableSnapshot) => ({
  chains: describeChains(state),
  curr: markerUnder(state, 'curr'),
  prev: markerUnder(state, 'prev'),
  lit: state.buckets.filter((bucket) => bucket.lit).map((bucket) => bucket.index),
  codeLine: state.codeLine,
  narration: state.narration,
});

test.describe('switching the hash table\'s collision strategy', () => {
  for (const s of SWITCHES) {
    test(`choosing ${STRATEGY_NAMES[s.to]} re-inserts the keys in bucket order as one animated run (${arrow(s)})`, async ({ page, visualiser, hashTable, hashChains }) => {
      const loggedErrors = watchPageErrors(page);
      const tables = new HashTableByStrategy(hashTable, hashChains);
      const picker = new HashTableStrategyPicker(page);

      const oracle = `/visualiser/hash-tables/${EMPTY_LINK[s.to]}, then insert ${s.keys.join(', ')} (the keys of ${s.link} in bucket order)`;
      await visualiser.open('hash-tables', EMPTY_LINK[s.to]);
      // Every stop below is stepped to with Next step and read until the drawing stops changing: about 50 stops in all
      // (the oracle's inserts, then the switch's clear, inserts and settle). At the default speed each takes about 2s to
      // play and settle, which ran past the 90s test timeout. 5×, the fastest speed offered (as crumbs-run.spec.ts uses),
      // stops at the same steps and shows the same drawing at each, in less time.
      await hashTable.transport.setSpeed(5);
      const probes: Record<number, string[]> = {};
      for (const key of s.keys) {
        await visualiser.runToEnd('insert', key);
        probes[key] = probeSequence(await tables.steps(s.to, `${oracle}, stepping through insert(${key})`));
      }
      expect(await tables.table(s.to, oracle), `${oracle}: the table ${name(s.to)} builds (${s.why})`).toBe(s.after);
      expect(await pathOf(visualiser.copyLink()), `${oracle}, Copy link: the link of that table`).toBe(`/visualiser/hash-tables/${s.copied}`);
      const final = await tables.placements(s.to, oracle);

      const ctx = `/visualiser/hash-tables/${s.link}, "${STRATEGY_NAMES[s.to]}" in the header's "Collision strategy" picker`;
      await visualiser.open('hash-tables', s.link);
      expect(await tables.table(s.from, `/visualiser/hash-tables/${s.link}`), `/visualiser/hash-tables/${s.link}: the table as opened (${name(s.from)})`).toBe(s.opened);
      expect(await picker.picked(`/visualiser/hash-tables/${s.link}`), `/visualiser/hash-tables/${s.link}: the strategy checked in the picker`).toBe(s.from);
      await hashTable.transport.setSpeed(5);

      await picker.choose(s.to, ctx);
      await hashTable.transport.skipToEnd(ctx);
      expect(await tables.table(s.to, `${ctx}, at the end`), `${ctx}, at the end: the keys ${show(s.keys)} re-inserted in bucket order under ${name(s.to)} (${s.why})`).toBe(s.after);
      expect(await hashTable.narration(), `${ctx}, at the end: the narration under the code panel's "Code" heading`).toEqual({ title: switchTitle(s.to), body: FINISHED });
      expect(await picker.picked(`${ctx}, at the end`), `${ctx}, at the end: the strategy checked in the picker`).toBe(s.to);

      await hashTable.transport.rewind();
      expect(
        await tables.table(s.from, `${ctx}, Back to the start`),
        `${ctx}, Back to the start, before any Next step: the run hasn't begun, so the table should read as it was opened, under ${name(s.from)}`,
      ).toBe(s.opened);

      const steps = await tables.steps(s.to, ctx);
      const run = `${ctx}: each Next step from Back to the start, with the keys drawn and where:\n  ${describeRun(steps).join('\n  ')}\n`;
      expect(steps.map((step) => step.title), `${run}the narration title at each Next step`).toEqual(steps.map(() => switchTitle(s.to)));
      expect(
        rebuildProblems(steps, s.keys, final, LAYOUT_OF[s.to], s.after, probes),
        `${run}the run should first show an empty ${name(s.to)} table (no keys, no DEL, buckets in a ${LAYOUT_OF[s.to]}), then add the keys one at a time in bucket order ${show(s.keys)}, each where it ends, never losing or moving one, and show ${s.after} from the last key on; each key should be inserted with ${name(s.to)}'s own steps, so the probe pointer (or, for chaining, curr) should visit the same places as in the oracle, ${show(probes)}`,
      ).toEqual([]);
      expect(steps[steps.length - 1]?.table, `${run}the table at the last Next step`).toBe(s.after);
      expect(loggedErrors(), `${ctx}: console errors and uncaught page errors through the switch and stepping through it`).toEqual([]);
    });
  }

  for (const s of SWITCHES) {
    test(`Copy link after switching ${arrow(s)} carries the ${s.copied[0]} prefix, and the link opens the same table on ${STRATEGY_NAMES[s.to]}`, async ({ page, visualiser, hashTable, hashChains }) => {
      const loggedErrors = watchPageErrors(page);
      const tables = new HashTableByStrategy(hashTable, hashChains);
      const picker = new HashTableStrategyPicker(page);
      const ctx = `/visualiser/hash-tables/${s.link}, "${STRATEGY_NAMES[s.to]}" in the picker, Skip to the end`;
      await visualiser.open('hash-tables', s.link);
      await tables.table(s.from, `/visualiser/hash-tables/${s.link}`);
      await picker.choose(s.to, ctx);
      await hashTable.transport.skipToEnd(ctx);
      expect(await tables.table(s.to, ctx), `${ctx}: the table after the switch (${s.why})`).toBe(s.after);

      const copied = await pathOf(visualiser.copyLink());
      expect(copied, `${ctx}, Copy link: the path should carry ${name(s.to)}'s prefix "${s.copied[0]}" and the switched table`).toBe(`/visualiser/hash-tables/${s.copied}`);

      const reopened = `opening ${copied}`;
      await visualiser.open('hash-tables', s.copied);
      expect(await tables.table(s.to, reopened), `${reopened}: the table as copied`).toBe(s.after);
      expect(await picker.picked(reopened), `${reopened}: the strategy checked in the picker`).toBe(s.to);
      expect(await pathOf(visualiser.copyLink()), `${reopened}, Copy link straight away: the same path should come back`).toBe(copied);
      expect(loggedErrors(), `${ctx}, then ${reopened}: console errors and uncaught page errors`).toEqual([]);
    });
  }

  test.describe('theme', () => {
    test.use({ colorScheme: 'light', viewport: WIDE });

    test('switching theme in the middle of a switch to quadratic probing keeps the re-insert at its step, with no errors', async ({ page, visualiser, hashTable, hashChains }) => {
      const s = SWITCHES[0];
      const ctx = `/visualiser/hash-tables/${s.link}, "${STRATEGY_NAMES[s.to]}" in the picker, Back to the start, Next step x3`;
      const view = new VisualiserStageView(page);
      const picker = new HashTableStrategyPicker(page);
      const tables = new HashTableByStrategy(hashTable, hashChains);
      const loggedErrors = watchPageErrors(page);
      await visualiser.open('hash-tables', s.link);
      await tables.table(s.from, `/visualiser/hash-tables/${s.link}`);
      await picker.choose(s.to, ctx);
      await hashTable.transport.skipToEnd(ctx);
      await hashTable.transport.rewind();
      await hashTable.nextStep(ctx);
      await hashTable.nextStep(ctx);
      const mid = await hashTable.nextStep(ctx);
      expect(await hashTable.transport.roundedProgress(ctx), `${ctx}: the switch should still be mid-run after 3 Next steps`).toBeLessThan(100);

      await view.switchTheme('dark', ctx);
      const after = await hashTable.settled(`${ctx}, switched light to dark`);
      expect(shape(after), `${ctx}, switched light to dark: the re-insert should stay at the same step`).toEqual(shape(mid));
      await hashTable.transport.play();
      await expect
        .poll(() => hashTable.transport.roundedProgress(ctx), { timeout: 60_000, message: `${ctx}, switched, then Play: Animation progress should reach 100` })
        .toBe(100);
      const end = await hashTable.settled(`${ctx}, switched, played to the end`);
      expect(describeSlots(end.slots), `${ctx}, switched, played to the end: the keys re-inserted under quadratic probing (${s.why})`).toBe(s.after);
      expect(end.narration, `${ctx}, switched, played to the end: the narration`).toEqual({ title: switchTitle(s.to), body: FINISHED });
      expect(await picker.picked(`${ctx}, played to the end`), `${ctx}, played to the end: the strategy checked in the picker`).toBe(s.to);
      expect(loggedErrors(), `${ctx}: console errors and uncaught page errors through the switch and the theme switch`).toEqual([]);
    });

    test('switching theme in the middle of a switch to separate chaining keeps the re-insert at its step, with no errors', async ({ page, visualiser, hashChains }) => {
      const s = SWITCHES[1];
      const ctx = `/visualiser/hash-tables/${s.link}, "${STRATEGY_NAMES[s.to]}" in the picker, Back to the start, Next step x3`;
      const view = new VisualiserStageView(page);
      const picker = new HashTableStrategyPicker(page);
      const loggedErrors = watchPageErrors(page);
      await visualiser.open('hash-tables', s.link);
      await picker.choose(s.to, ctx);
      await hashChains.transport.skipToEnd(ctx);
      await hashChains.transport.rewind();
      await hashChains.nextStep(ctx);
      await hashChains.nextStep(ctx);
      const mid = await hashChains.nextStep(ctx);
      expect(await hashChains.transport.roundedProgress(ctx), `${ctx}: the switch should still be mid-run after 3 Next steps`).toBeLessThan(100);

      await view.switchTheme('dark', ctx);
      const after = await hashChains.settled(`${ctx}, switched light to dark`);
      expect(chainShape(after), `${ctx}, switched light to dark: the re-insert should stay at the same step`).toEqual(chainShape(mid));
      await hashChains.transport.play();
      await expect
        .poll(() => hashChains.transport.roundedProgress(ctx), { timeout: 60_000, message: `${ctx}, switched, then Play: Animation progress should reach 100` })
        .toBe(100);
      const end = await hashChains.settled(`${ctx}, switched, played to the end`);
      expect(describeChains(end).join(' | '), `${ctx}, switched, played to the end: the keys re-inserted as chains (${s.why})`).toBe(s.after);
      expect(end.narration, `${ctx}, switched, played to the end: the narration`).toEqual({ title: switchTitle(s.to), body: FINISHED });
      expect(await picker.picked(`${ctx}, played to the end`), `${ctx}, played to the end: the strategy checked in the picker`).toBe(s.to);
      expect(loggedErrors(), `${ctx}: console errors and uncaught page errors through the switch and the theme switch`).toEqual([]);
    });
  });

  for (const r of REFUSALS) {
    test(`a switch the keys don't fit changes nothing, and the Operations error line names the key (${arrow(r)}, ${r.key})`, async ({ page, visualiser, hashTable, hashChains }) => {
      const loggedErrors = watchPageErrors(page);
      const tables = new HashTableByStrategy(hashTable, hashChains);
      const picker = new HashTableStrategyPicker(page);
      const opened = `/visualiser/hash-tables/${r.link}`;
      const ctx = `${opened} (${name(r.from)}) at 1440x900, "${STRATEGY_NAMES[r.to]}" in the picker`;
      const playback = new StagePlayback(page);
      const position = async (at: string) => ({ ...(await playback.state(at)), progress: await hashTable.transport.progress(at) });
      // Wide enough for the playback's "Step N of M" readout, which only shows on screens wider than 1360px.
      await page.setViewportSize(WIDE);
      await visualiser.open('hash-tables', r.link);
      expect(await tables.table(r.from, opened), `${opened}: the table as opened`).toBe(r.opened);
      const link = await pathOf(visualiser.copyLink());
      const narration = await hashTable.narration();
      const before = await position(opened);

      const keyChanges = await drawnKeyChangesDuring(page, async () => {
        await picker.choose(r.to, ctx);
        await expect
          .poll(async () => straight(await visualiser.operationError('insert')), {
            message: `${ctx}: the Operations panel's error line should name the first key in bucket order that doesn't fit (${r.why})`,
          })
          .toBe(refusedMessage(r));
        await expect
          .poll(() => picker.picked(ctx), { message: `${ctx}: the picker should go back to the table's strategy, ${STRATEGY_NAMES[r.from]}` })
          .toBe(r.from);
        expect(await tables.table(r.from, `${ctx}, refused`), `${ctx}, refused: the table should stay as it was, under ${name(r.from)}`).toBe(r.opened);
      });
      expect(
        keyChanges,
        `${ctx}: from the click until the picker went back and the table settled, the keys drawn should never change (no rebuild that plays and then rolls back); each change seen`,
      ).toEqual([]);
      expect(await hashTable.narration(), `${ctx}, refused: nothing should play, so the narration stays as it was`).toEqual(narration);
      expect(
        await position(`${ctx}, refused`),
        `${ctx}, refused: nothing should play, so the play button, the "Step N of M" readout (position and run length) and Animation progress should be as before the click`,
      ).toEqual(before);
      expect(await pathOf(visualiser.copyLink()), `${ctx}, refused, Copy link: the link should be the one the table had`).toBe(link);
      await expect
        .poll(() => visualiser.errorInView(), { message: `${ctx}, refused: how much of the error line's height is on screen (1 is all of it)` })
        .toBe(1);
      expect(loggedErrors(), `${ctx}: console errors and uncaught page errors`).toEqual([]);
    });
  }

  // The Operations panel is taller than the shorter window, and scrolls inside itself.
  for (const { height, scrolls } of [{ height: 720, scrolls: false }, { height: 580, scrolls: true }]) test.describe(`on a 1280x${height} laptop`, () => {
    test.use({ viewport: { width: 1280, height } });

    test('a switch the keys don\'t fit shows the Operations error line fully on screen', async ({ page, visualiser, hashTable }) => {
      const r = REFUSALS[0];
      const opened = `/visualiser/hash-tables/${r.link} at 1280x${height}`;
      const ctx = `${opened}, "${STRATEGY_NAMES[r.to]}" in the header's picker`;
      const picker = new HashTableStrategyPicker(page);
      const loggedErrors = watchPageErrors(page);
      await visualiser.open('hash-tables', r.link);
      expect(describeSlots((await hashTable.settled(opened)).slots), `${opened}: the table as opened`).toBe(r.opened);

      await picker.choose(r.to, ctx);
      await expect
        .poll(async () => straight(await visualiser.operationError('insert')), { message: `${ctx}: the Operations panel's error line (${r.why})` })
        .toBe(refusedMessage(r));
      await expect
        .poll(() => visualiser.errorInView(), { message: `${ctx}: how much of the error line's height is on screen. Expected 1 (all of it); received the fraction on screen` })
        .toBe(1);
      expect((await visualiser.operationsScrollTop()) > 0, `${ctx}: whether the Operations panel scrolled inside itself to show the line, which it only has to when it is too tall for the window`).toBe(scrolls);
      expect(loggedErrors(), `${ctx}: console errors and uncaught page errors`).toEqual([]);
    });
  });

  test.describe('on a 390x844 phone', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('a switch the keys don\'t fit scrolls the Operations error line into view', async ({ page, visualiser, hashTable }) => {
      const r = REFUSALS[0];
      const opened = `/visualiser/hash-tables/${r.link} at 390x844`;
      const ctx = `${opened}, "${STRATEGY_NAMES[r.to]}" in the header's picker`;
      const picker = new HashTableStrategyPicker(page);
      const loggedErrors = watchPageErrors(page);
      await visualiser.open('hash-tables', r.link);
      expect(describeSlots((await hashTable.settled(opened)).slots), `${opened}: the table as opened`).toBe(r.opened);
      const top = await visualiser.scrollY();
      expect(top, `${opened}: the page should open scrolled to the top (window.scrollY)`).toBe(0);
      expect(
        await visualiser.operationsInView(),
        `Setup: ${opened}, scrolled to the top, the Operations panel should reach below the bottom of the screen, so this test can tell whether its error line is scrolled into view. Received the fraction of the panel's height on screen`,
      ).toBeLessThan(1);

      await picker.choose(r.to, ctx);
      await expect
        .poll(async () => straight(await visualiser.operationError('insert')), { message: `${ctx}: the Operations panel's error line (${r.why})` })
        .toBe(refusedMessage(r));
      await expect
        .poll(() => visualiser.errorInView(), {
          message: `${ctx}: the page should scroll the error line into view, from the picker at the top of the page. Expected 1 (all of its height on screen); received the fraction on screen`,
        })
        .toBe(1);
      expect(
        await visualiser.scrollY(),
        `${ctx}: the page should have scrolled down to the error line, so window.scrollY should be greater than ${top}, where it was before choosing`,
      ).toBeGreaterThan(top);
      expect(await picker.picked(ctx), `${ctx}: the strategy checked in the picker`).toBe(r.from);
      expect(loggedErrors(), `${ctx}: console errors and uncaught page errors`).toEqual([]);
    });
  });
});
