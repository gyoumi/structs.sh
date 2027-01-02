import { test, expect } from '../support/test';
import { describeSlots, type HashTablePage } from '../support/hash-table-page';
import { expectGeneratedTable, table, type ProbingStrategy } from '../support/hash-table-checks';
import { describeChains, generatedChainProblems, layoutProblems } from '../support/hash-table-chaining-page';
import {
  bucketsOutOfView,
  chainedTable,
  EMPTY_LINK,
  HashTableStrategyPicker,
  STRATEGIES,
  STRATEGY_NAMES,
  type Strategy,
} from '../support/hash-table-strategy';
import { watchPageErrors } from '../support/page-errors';
import type { DetailedVisualiserPage } from '../support/visualiser-details';

/**
 * The hash table's "Collision strategy" picker in the page header (11c in section 28 of docs/structs-compiler.md): the
 * heap's shared variant picker, with the radios Linear probing, Quadratic probing, Double hashing and Separate chaining, checked for
 * the strategy of the table on screen. A share link's prefix names that strategy: `s` (or `empty`, or plain keys)
 * linear, `q` quadratic, `d` double hashing, `c` chaining. Clear and New hash table keep the strategy the picker
 * shows, as the heap's keep its order. How the header fits, and the picker by keyboard, are in header-picker.spec.ts, and
 * switching strategy in hash-table-switch.spec.ts.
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
const show = (value: unknown) => JSON.stringify(value);
/** A desktop screen tall enough for chaining's whole column at the hash table's smallest readable scale. */
const TALL = { width: 1440, height: 1000 };
const pathOf = async (link: Promise<string>) => new URL(await link).pathname;

const OPENS: { link: string | undefined; path: string; strategy: Strategy; what: string }[] = [
  { link: undefined, path: '/visualiser/hash-tables', strategy: 'linear', what: 'no data: a random linear table' },
  { link: 'empty', path: '/visualiser/hash-tables/empty', strategy: 'linear', what: 'an empty linear table' },
  { link: '122334', path: '/visualiser/hash-tables/122334', strategy: 'linear', what: 'plain keys, inserted by linear probing' },
  { link: 's--12xx34--------------', path: '/visualiser/hash-tables/s--12xx34--------------', strategy: 'linear', what: 'the s prefix' },
  { link: QUADRATIC, path: `/visualiser/hash-tables/${QUADRATIC}`, strategy: 'quadratic', what: 'the q prefix' },
  { link: DOUBLE, path: `/visualiser/hash-tables/${DOUBLE}`, strategy: 'double', what: 'the d prefix' },
  { link: CHAINED, path: `/visualiser/hash-tables/${CHAINED}`, strategy: 'chaining', what: 'the c prefix' },
];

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
  strategy: ProbingStrategy,
  context: string,
) => {
  const seen: string[] = [];
  for (let press = 1; press <= NEW_PRESSES; press += 1) {
    const ctx = `${context}, New hash table press ${press} of ${NEW_PRESSES}`;
    await visualiser.createNew();
    expectGeneratedTable((await hashTable.settled(ctx)).slots, ctx, strategy);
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
      expect(generatedChainProblems(fresh), `${renewed}: the new table's keys (${describeChains(fresh).join(' | ')})`).toEqual([]);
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
