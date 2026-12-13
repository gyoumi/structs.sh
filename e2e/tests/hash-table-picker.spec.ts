import { test, expect } from '../support/test';
import { describeSlots, keysOf, type HashTablePage } from '../support/hash-table-page';
import { table } from '../support/hash-table-checks';
import { bucketsOutOfView, describeChains, layoutProblems, type HashTableChainingPage } from '../support/hash-table-chaining-page';
import {
  chainedTable,
  EMPTY_LINK,
  HashTableStrategyPicker,
  placementProblems,
  STRATEGIES,
  STRATEGY_NAMES,
  type OpenAddressing,
  type Strategy,
} from '../support/hash-table-strategy';
import { watchPageErrors } from '../support/page-errors';
import type { TopicSlug } from '../support/topics';
import type { DetailedVisualiserPage } from '../support/visualiser-details';

/**
 * The hash table's "Collision strategy" picker in the page header (docs/hash-table-v2.md, step 3b): the heap's shared
 * variant picker, with the radios Linear probing, Quadratic probing, Double hashing and Separate chaining, checked for
 * the strategy of the table on screen. A share link's prefix names that strategy: `s` (or `empty`, or plain keys)
 * linear, `q` quadratic, `d` double hashing, `c` chaining. Clear and New hash table keep the strategy the picker
 * shows, as the heap's keep its order. With any of the four radios checked, the header fits 1440, 600 and 390 pixel
 * wide screens, as the heap's does with its two. Switching strategy is in hash-table-switch.spec.ts.
 *
 * Tables used here:
 * - s--12xx34--------------: linear, 12 in 1, DEL in 2, 34 in 3.
 * - q0011--03xx--------33--: quadratic, 0 in 0, 11 in 1, 3 in 3, DEL in 4, 33 in 9.
 * - d--12--------06--------: double hashing, 12 in 1, 6 in 6.
 * - c-1223---------: chaining, 12 → 23 in bucket 1.
 * - s211223xx34----------10: linear; choosing Separate chaining turns it into 12 → 23 → 34 in 1 and 21 → 10 in 10.
 */

const CHAINED = 'c-1223---------';
const QUADRATIC = 'q0011--03xx--------33--';
const DOUBLE = 'd--12--------06--------';
const OTHER_TOPICS: TopicSlug[] = ['linked-lists', 'binary-search-trees', 'avl-trees', 'sorting-algorithms'];
const show = (value: unknown) => JSON.stringify(value);
/** A desktop screen tall enough for chaining's whole column at the hash table's smallest readable scale. */
const TALL = { width: 1440, height: 1000 };
const pathOf = async (link: Promise<string>) => new URL(await link).pathname;

/**
 * Widths around the header's wrap width, where the header keeps one row and the four-radio picker must fit in it
 * (1121 and up) or the picker moves under the brand (1120 and down).
 */
const HEADER_CROWDING_WIDTHS = [1300, 1260, 1250, 1200, 1160, 1121, 1120];

/** A link that opens each strategy, for checking the header with that strategy's radio checked. */
const FIT_LINKS: Record<Strategy, string> = {
  linear: 's--12xx34--------------',
  quadratic: QUADRATIC,
  double: DOUBLE,
  chaining: CHAINED,
};

const OPENS: { link: string | undefined; path: string; strategy: Strategy; what: string }[] = [
  { link: undefined, path: '/visualiser/hash-tables', strategy: 'linear', what: 'no data: a random linear table' },
  { link: 'empty', path: '/visualiser/hash-tables/empty', strategy: 'linear', what: 'an empty linear table' },
  { link: '122334', path: '/visualiser/hash-tables/122334', strategy: 'linear', what: 'plain keys, inserted by linear probing' },
  { link: 's--12xx34--------------', path: '/visualiser/hash-tables/s--12xx34--------------', strategy: 'linear', what: 'the s prefix' },
  { link: QUADRATIC, path: `/visualiser/hash-tables/${QUADRATIC}`, strategy: 'quadratic', what: 'the q prefix' },
  { link: DOUBLE, path: `/visualiser/hash-tables/${DOUBLE}`, strategy: 'double', what: 'the d prefix' },
  { link: CHAINED, path: `/visualiser/hash-tables/${CHAINED}`, strategy: 'chaining', what: 'the c prefix' },
];

/** Checks New hash table's keys on a chained table: 5 or 6 distinct keys from 0 to 99, each in chain k % 11, two sharing one. */
const expectGeneratedChains = (chains: number[][], context: string) => {
  const keys = chains.flat();
  const drawn = show(chains);
  expect(keys.length, `${context}: number of keys stored (chains ${drawn})`).toBeGreaterThanOrEqual(5);
  expect(keys.length, `${context}: number of keys stored (chains ${drawn})`).toBeLessThanOrEqual(6);
  expect(new Set(keys).size, `${context}: keys should be distinct (chains ${drawn})`).toBe(keys.length);
  expect(keys.every((key) => key >= 0 && key <= 99), `${context}: every key should be from 0 to 99 (chains ${drawn})`).toBe(true);
  const misplaced = chains.flatMap((chain, b) => chain.filter((key) => key % 11 !== b).map((key) => `${key} in chain ${b}`));
  expect(misplaced, `${context}: keys not in chain k % 11 (chains ${drawn})`).toEqual([]);
  expect(Math.max(...chains.map((chain) => chain.length)), `${context}: the longest chain; at least two keys should share a bucket (chains ${drawn})`).toBeGreaterThanOrEqual(2);
};

/** Each bucket's keys, read from the chained table once it settles. */
const chainKeys = async (hashChains: HashTableChainingPage, context: string) =>
  (await hashChains.settled(context)).chains.map((nodes) => nodes.map((node) => Number(node.key)));

/**
 * Checks New hash table's keys on a probing table: 5 or 6 distinct keys from 0 to 99, two sharing a home bucket, no
 * DEL, each placed as `strategy` places it. v1's generator (generateKeys.ts) makes sure two keys share a home bucket
 * and picks the rest at random, so most tables have just one collision. Then linear and quadratic probing both put
 * the second key in h + 1 and can't be told apart, but double hashing puts it in h + (7 − k % 7), which differs unless
 * k % 7 is 6. So the double-hashing case is the one that shows a generator ignoring the strategy.
 */
const expectGeneratedSlots = async (hashTable: HashTablePage, strategy: OpenAddressing, context: string) => {
  const { slots } = await hashTable.settled(context);
  const keys = keysOf(slots);
  const drawn = describeSlots(slots);
  expect(keys.length, `${context}: number of keys stored (${drawn})`).toBeGreaterThanOrEqual(5);
  expect(keys.length, `${context}: number of keys stored (${drawn})`).toBeLessThanOrEqual(6);
  expect(new Set(keys).size, `${context}: keys should be distinct (${drawn})`).toBe(keys.length);
  expect(new Set(keys.map((key) => key % 11)).size, `${context}: at least two keys should share a home bucket k % 11 (${drawn})`).toBeLessThan(keys.length);
  expect(slots.filter((slot) => slot.kind === 'tombstone').map((slot) => slot.index), `${context}: DEL buckets in a new table (${drawn})`).toEqual([]);
  expect(
    placementProblems(slots, strategy),
    `${context}: keys not where ${STRATEGY_NAMES[strategy].toLowerCase()} would put them in some order: each should be on its own probe sequence with every bucket before it on that sequence full (${drawn})`,
  ).toEqual([]);
};

/** How many times the New hash table tests press New: a generator that ignores the strategy rarely fits it 5 times running. */
const NEW_PRESSES = 5;

/**
 * Presses New hash table `NEW_PRESSES` times on a `strategy` table, waiting each time for the table to settle, and
 * checks each one is a generated table placed by `strategy`, with `strategy` still checked in the picker. Two random
 * tables can be the same, so no press has to change the table, but the presses together must give at least two.
 */
const expectNewTablesKeep = async (
  visualiser: DetailedVisualiserPage,
  hashTable: HashTablePage,
  picker: HashTableStrategyPicker,
  strategy: OpenAddressing,
  context: string,
) => {
  const seen: string[] = [];
  for (let press = 1; press <= NEW_PRESSES; press += 1) {
    const ctx = `${context}, New hash table press ${press} of ${NEW_PRESSES}`;
    await visualiser.createNew();
    await expectGeneratedSlots(hashTable, strategy, ctx);
    expect(await picker.picked(ctx), `${ctx}: New hash table should keep ${STRATEGY_NAMES[strategy]} checked in the picker`).toBe(strategy);
    seen.push(describeSlots((await hashTable.settled(ctx)).slots));
  }
  expect(new Set(seen).size, `${context}: different tables across ${NEW_PRESSES} New hash table presses (tables ${show(seen)})`).toBeGreaterThanOrEqual(2);
};

test.describe('hash table collision strategy picker', () => {
  test('the header shows a Collision strategy picker with the four strategies, checked for the table each link opens', async ({ page, visualiser }) => {
    const loggedErrors = watchPageErrors(page);
    const picker = new HashTableStrategyPicker(page);
    for (const { link, path, strategy, what } of OPENS) {
      const ctx = `${path} (${what})`;
      await visualiser.open('hash-tables', link);
      expect(await picker.options(ctx), `${ctx}: the radios of the header's "Collision strategy" picker, in page order`).toEqual(
        STRATEGIES.map((s) => STRATEGY_NAMES[s]),
      );
      expect(await picker.picked(ctx), `${ctx}: the radio checked should be the link's strategy, ${STRATEGY_NAMES[strategy]}`).toBe(strategy);
    }
    expect(loggedErrors(), 'opening each link: console errors and uncaught page errors').toEqual([]);
  });

  for (const strategy of STRATEGIES) {
    test(`the header fits the viewport with ${STRATEGY_NAMES[strategy]} checked in the Collision strategy picker at 1440, 600 and 390 pixels wide, keeping Tab order and focus as it resizes`, async ({ page, visualiser }) => {
      const picker = new HashTableStrategyPicker(page);
      const name = STRATEGY_NAMES[strategy];
      const link = FIT_LINKS[strategy];
      const opened = `/visualiser/hash-tables/${link} (${name} checked in the "Collision strategy" picker) opened once at 1440x900`;
      const resize = async (width: number, height: number, pickerRow: 'inline' | 'below') => {
        const ctx = `${opened}, then resized to ${width}x${height} without reloading`;
        await page.setViewportSize({ width, height });
        await picker.waitForRow(pickerRow, ctx);
        return ctx;
      };
      const expectHeaderFits = async (ctx: string) => {
        const layout = await picker.headerLayout(ctx);
        const past = `header elements past the ${layout.viewportWidth}px viewport: ${show(layout.overflowing)}; layout reported ${show(layout)}`;
        expect.soft(layout.headerOverflowPx, `${ctx}: how far the page header (brand, Data structures navigation, "Collision strategy" picker, buttons) sticks out sideways; ${past}`).toBeLessThanOrEqual(0);
        expect.soft(layout.pageOverflowPx, `${ctx}: how far the page scrolls sideways; ${past}`).toBeLessThanOrEqual(0);
        expect.soft(layout.pickerRight, `${ctx}: the "Collision strategy" picker's right edge should be inside the ${layout.viewportWidth}px viewport; ${past}`).toBeLessThanOrEqual(layout.viewportWidth);
        expect.soft(layout.pickerOverflowPx, `${ctx}: how far the "Collision strategy" picker's radios (the checked ${name} radio shifts when checked) stick out of the picker's own box (scrollWidth - clientWidth); ${past}`).toBeLessThanOrEqual(0);
        const tabs = await picker.headerTabOrder(ctx);
        const pressed = `Tab from "structs.sh home" focused ${show(tabs.labels)}`;
        expect.soft(tabs.problems, `${ctx}: pressing Tab through the header should never move focus up to a row drawn above the control it left; ${pressed}`).toEqual([]);
        expect.soft(tabs.labels, `${ctx}: pressing Tab through the header should reach the checked "${name}" radio; ${pressed}`).toContain(name);
      };
      const expectFocusKept = async (ctx: string, from: string) =>
        expect.soft(await picker.focusedHeaderControl(), `${ctx}: with the checked "${name}" radio focused by Tab at ${from}, moving the "Collision strategy" picker to its new row should keep focus on it (null: focus left the header, dropped to <body>)`).toBe(name);

      await page.setViewportSize({ width: 1440, height: 900 });
      await visualiser.open('hash-tables', link);
      expect(await picker.picked(opened), `${opened}: the link's strategy should check ${name} in the "Collision strategy" picker`).toBe(strategy);
      await expectHeaderFits(opened);
      await picker.tabToChecked(opened);
      const narrow = await resize(600, 900, 'below');
      await expectFocusKept(narrow, '1440x900');
      await expectHeaderFits(narrow);
      const phone = await resize(390, 844, 'below');
      await expectHeaderFits(phone);
      await picker.tabToChecked(phone);
      await expectFocusKept(await resize(1440, 900, 'inline'), '390x844');
    });
  }

  for (const strategy of ['linear', 'chaining'] as const) {
    test(`with ${STRATEGY_NAMES[strategy]} checked, no header control overlaps another or is cut off, and the header doesn't overflow, from 1300 down to 1120 pixels wide`, async ({ page, visualiser }) => {
      const picker = new HashTableStrategyPicker(page);
      const name = STRATEGY_NAMES[strategy];
      const link = FIT_LINKS[strategy];
      for (const width of HEADER_CROWDING_WIDTHS) {
        const ctx = `/visualiser/hash-tables/${link} opened at ${width}x900 with ${name} checked in the "Collision strategy" picker (which may sit on the brand's row or below it)`;
        await page.setViewportSize({ width, height: 900 });
        await visualiser.open('hash-tables', link);
        expect(await picker.picked(ctx), `${ctx}: the checked radio`).toBe(strategy);
        const crowding = await picker.headerCrowding(ctx);
        const drawn = `header controls ${show(crowding.controls)}`;
        expect.soft(crowding.overlaps, `${ctx}: header controls that overlap each other; ${drawn}`).toEqual([]);
        expect.soft(crowding.clipped, `${ctx}: header controls cut off by the viewport or a clipping header element; ${drawn}`).toEqual([]);
        expect.soft(crowding.headerOverflowPx, `${ctx}: the header's content width past its own width (scrollWidth - clientWidth); ${drawn}`).toBeLessThanOrEqual(0);
      }
    });
  }

  test('the other visualisers’ headers show no variant picker', async ({ page, visualiser }) => {
    const picker = new HashTableStrategyPicker(page);
    for (const topic of OTHER_TOPICS) {
      await visualiser.open(topic);
      expect(
        await picker.headerPickers(),
        `/visualiser/${topic}: radio groups or comboboxes in the page header; the variant picker shows only for topics that declare variants`,
      ).toEqual([]);
    }
  });

  test.describe('switching strategy refits the stage', () => {
    /**
     * Tall enough that the stage can fit chaining's whole column of 11 buckets. On a shorter screen the hash table's
     * smallest readable scale (`minScale`) stops the column shrinking to fit, and the stage pans to it instead, so
     * "every bucket in view" would not hold even for a table opened straight from its link. The first check below
     * makes sure this viewport is tall enough.
     */
    test.use({ viewport: TALL });

    test(`switching an empty table between linear probing and separate chaining refits the stage, so all 11 buckets are in view, as a column and then as a row (${TALL.width}x${TALL.height})`, async ({ page, visualiser, hashChains, hashTable }) => {
      const loggedErrors = watchPageErrors(page);
      const picker = new HashTableStrategyPicker(page);
      const fresh = `/visualiser/hash-tables/${EMPTY_LINK.chaining} (an empty chained table, opened from its link) at ${TALL.width}x${TALL.height}`;
      await visualiser.open('hash-tables', EMPTY_LINK.chaining);
      await hashChains.settled(fresh);
      expect(
        bucketsOutOfView(await hashChains.screenGeometry(fresh)),
        `${fresh}: buckets outside the stage's visible area. This viewport should be tall enough to show chaining's whole column; if not, the test's viewport needs to grow, not the app`,
      ).toEqual([]);

      const opened = `/visualiser/hash-tables/${EMPTY_LINK.linear} (an empty linear table) at ${TALL.width}x${TALL.height}`;
      await visualiser.open('hash-tables', EMPTY_LINK.linear);
      expect(describeSlots((await hashTable.settled(opened)).slots), `${opened}: the table as opened`).toBe(table({}));
      expect(bucketsOutOfView(await hashChains.screenGeometry(opened)), `${opened}: buckets of the row outside the stage's visible area`).toEqual([]);

      const chained = `${opened}, "${STRATEGY_NAMES.chaining}" in the picker`;
      await picker.choose('chaining', chained);
      const column = await hashChains.settled(chained);
      expect(describeChains(column).join(' | '), `${chained}: an empty chained table`).toBe(chainedTable({}));
      expect(layoutProblems(column), `${chained}: the buckets should be drawn as chaining's column`).toEqual([]);
      expect(
        bucketsOutOfView(await hashChains.screenGeometry(chained)),
        `${chained}: buckets of the column outside the stage's visible area; the stage should refit to the taller column, as it fits a chained table opened from its link, not stay framed on the old row`,
      ).toEqual([]);

      const linear = `${chained}, then "${STRATEGY_NAMES.linear}" in the picker`;
      await picker.choose('linear', linear);
      expect(describeSlots((await hashTable.settled(linear)).slots), `${linear}: an empty linear table`).toBe(table({}));
      expect(await picker.picked(linear), `${linear}: the radio checked`).toBe('linear');
      expect(
        bucketsOutOfView(await hashChains.screenGeometry(linear)),
        `${linear}: buckets of the row outside the stage's visible area; the stage should refit to the wide row, not stay framed on the old column`,
      ).toEqual([]);
      expect(loggedErrors(), `${linear}: console errors and uncaught page errors`).toEqual([]);
    });
  });

  test.describe('Clear and New hash table keep the strategy the picker shows', () => {
    test('Clear on a chained table (a c link) leaves an empty chained table that chains the next insert, and New hash table keeps separate chaining', async ({ page, visualiser, hashChains }) => {
      const loggedErrors = watchPageErrors(page);
      const picker = new HashTableStrategyPicker(page);
      const ctx = `/visualiser/hash-tables/${CHAINED}, Clear`;
      await visualiser.open('hash-tables', CHAINED);
      expect(describeChains(await hashChains.settled(`/visualiser/hash-tables/${CHAINED}`)).join(' | '), `/visualiser/hash-tables/${CHAINED}: the chains`).toBe(
        chainedTable({ 1: [12, 23] }),
      );

      await visualiser.clear();
      const cleared = await hashChains.settled(ctx);
      expect(describeChains(cleared).join(' | '), `${ctx}: every chain should be empty`).toBe(chainedTable({}));
      expect(layoutProblems(cleared), `${ctx}: the empty table should still be drawn as chaining's column of buckets`).toEqual([]);
      expect(await picker.picked(ctx), `${ctx}: Clear should keep ${STRATEGY_NAMES.chaining} checked in the picker`).toBe('chaining');
      expect(await pathOf(visualiser.copyLink()), `${ctx}, Copy link: an empty chained table`).toBe(`/visualiser/hash-tables/${EMPTY_LINK.chaining}`);

      const inserted = `${ctx}, then insert(0) and insert(11)`;
      await visualiser.runToEnd('insert', 0);
      await visualiser.runToEnd('insert', 11);
      expect(
        describeChains(await hashChains.settled(inserted)).join(' | '),
        `${inserted}: 11 is appended after 0 in chain 0 only if the cleared table kept separate chaining (linear probing would put it in bucket 1)`,
      ).toBe(chainedTable({ 0: [0, 11] }));

      const renewed = `${inserted}, then New hash table`;
      await visualiser.createNew();
      await expect
        .poll(async () => describeChains(await hashChains.state()).join(' | '), { message: `${renewed}: the table should change from 0 → 11 in chain 0` })
        .not.toBe(chainedTable({ 0: [0, 11] }));
      const fresh = await hashChains.settled(renewed);
      expect(layoutProblems(fresh), `${renewed}: the new table should be drawn as chaining's column of buckets`).toEqual([]);
      expectGeneratedChains(await chainKeys(hashChains, renewed), renewed);
      expect(await picker.picked(renewed), `${renewed}: New hash table should keep ${STRATEGY_NAMES.chaining} checked in the picker`).toBe('chaining');
      expect(await pathOf(visualiser.copyLink()), `${renewed}, Copy link: the path should carry the c prefix`).toMatch(/^\/visualiser\/hash-tables\/c/);
      expect(loggedErrors(), `${ctx}: console errors and uncaught page errors`).toEqual([]);
    });

    test('Clear on a quadratic table (a q link) leaves an empty quadratic table, and New hash table keeps quadratic probing', async ({ page, visualiser, hashTable }) => {
      const loggedErrors = watchPageErrors(page);
      const picker = new HashTableStrategyPicker(page);
      const ctx = `/visualiser/hash-tables/${QUADRATIC}, Clear`;
      await visualiser.open('hash-tables', QUADRATIC);
      await visualiser.clear();
      expect(describeSlots((await hashTable.settled(ctx)).slots), `${ctx}: every bucket should be empty, DEL included`).toBe(table({}));
      expect(await picker.picked(ctx), `${ctx}: Clear should keep ${STRATEGY_NAMES.quadratic} checked in the picker`).toBe('quadratic');
      expect(await pathOf(visualiser.copyLink()), `${ctx}, Copy link: an empty quadratic table keeps its prefix`).toBe(`/visualiser/hash-tables/${EMPTY_LINK.quadratic}`);

      const inserted = `${ctx}, then insert(0), insert(11) and insert(22)`;
      for (const key of [0, 11, 22]) await visualiser.runToEnd('insert', key);
      expect(
        describeSlots((await hashTable.settled(inserted)).slots),
        `${inserted}: all hash to 0, and quadratic probing puts 22 in 0 + 2² = 4 (linear probing would put it in 2)`,
      ).toBe(table({ 0: 0, 1: 11, 4: 22 }));

      const renewed = `${inserted}, then New hash table`;
      await expectNewTablesKeep(visualiser, hashTable, picker, 'quadratic', inserted);
      expect(await pathOf(visualiser.copyLink()), `${renewed} x${NEW_PRESSES}, Copy link: the path should carry the q prefix`).toMatch(/^\/visualiser\/hash-tables\/q/);
      expect(loggedErrors(), `${ctx}: console errors and uncaught page errors`).toEqual([]);
    });

    test('Clear on a double-hashing table (a d link) leaves an empty double-hashing table', async ({ page, visualiser, hashTable }) => {
      const loggedErrors = watchPageErrors(page);
      const picker = new HashTableStrategyPicker(page);
      const ctx = `/visualiser/hash-tables/${DOUBLE}, Clear`;
      await visualiser.open('hash-tables', DOUBLE);
      await visualiser.clear();
      expect(describeSlots((await hashTable.settled(ctx)).slots), `${ctx}: every bucket should be empty`).toBe(table({}));
      expect(await picker.picked(ctx), `${ctx}: Clear should keep ${STRATEGY_NAMES.double} checked in the picker`).toBe('double');
      expect(await pathOf(visualiser.copyLink()), `${ctx}, Copy link: an empty double-hashing table keeps its prefix`).toBe(`/visualiser/hash-tables/${EMPTY_LINK.double}`);

      const inserted = `${ctx}, then insert(0) and insert(11)`;
      for (const key of [0, 11]) await visualiser.runToEnd('insert', key);
      expect(
        describeSlots((await hashTable.settled(inserted)).slots),
        `${inserted}: both hash to 0, and double hashing steps 11 by 7 − 11 % 7 = 3 to bucket 3 (linear probing would put it in 1)`,
      ).toBe(table({ 0: 0, 3: 11 }));
      expect(loggedErrors(), `${ctx}: console errors and uncaught page errors`).toEqual([]);
    });

    test('New hash table on a double-hashing table (a d link) gives random keys placed by double hashing', async ({ page, visualiser, hashTable }) => {
      const loggedErrors = watchPageErrors(page);
      const picker = new HashTableStrategyPicker(page);
      const opened = `/visualiser/hash-tables/${DOUBLE}`;
      const ctx = `${opened}, New hash table`;
      await visualiser.open('hash-tables', DOUBLE);
      const before = describeSlots((await hashTable.settled(opened)).slots);
      expect(before, `${opened}: the table as opened`).toBe(table({ 1: 12, 6: 6 }));

      await expectNewTablesKeep(visualiser, hashTable, picker, 'double', opened);
      expect(await pathOf(visualiser.copyLink()), `${ctx} x${NEW_PRESSES}, Copy link: the path should carry the d prefix`).toMatch(/^\/visualiser\/hash-tables\/d/);
      expect(loggedErrors(), `${ctx}: console errors and uncaught page errors`).toEqual([]);
    });

    test('Clear after choosing Separate chaining in the picker leaves an empty chained table that chains the next insert', async ({ page, visualiser, hashChains }) => {
      const loggedErrors = watchPageErrors(page);
      const picker = new HashTableStrategyPicker(page);
      const link = 's211223xx34----------10';
      const switched = `/visualiser/hash-tables/${link}, "${STRATEGY_NAMES.chaining}" in the picker`;
      await visualiser.open('hash-tables', link);
      await picker.choose('chaining', switched);
      await hashChains.transport.skipToEnd(switched);
      expect(describeChains(await hashChains.settled(switched)).join(' | '), `${switched}: the keys re-inserted as chains before Clear`).toBe(
        chainedTable({ 1: [12, 23, 34], 10: [21, 10] }),
      );

      const ctx = `${switched}, Clear`;
      await visualiser.clear();
      const cleared = await hashChains.settled(ctx);
      expect(describeChains(cleared).join(' | '), `${ctx}: every chain should be empty`).toBe(chainedTable({}));
      expect(layoutProblems(cleared), `${ctx}: the empty table should still be drawn as chaining's column of buckets`).toEqual([]);
      expect(await picker.picked(ctx), `${ctx}: Clear should keep ${STRATEGY_NAMES.chaining} checked in the picker`).toBe('chaining');

      const inserted = `${ctx}, then insert(0) and insert(11)`;
      await visualiser.runToEnd('insert', 0);
      await visualiser.runToEnd('insert', 11);
      expect(describeChains(await hashChains.settled(inserted)).join(' | '), `${inserted}: 11 should be appended after 0 in chain 0`).toBe(chainedTable({ 0: [0, 11] }));
      expect(loggedErrors(), `${ctx}: console errors and uncaught page errors`).toEqual([]);
    });
  });
});
