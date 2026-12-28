import { test, expect } from '../support/test';
import { describeSlots, type HashTableState, keysOf } from '../support/hash-table-page';
import { expectGeneratedTable, expectPointer, FINISHED, type FilledBuckets, hashTableLink, probeOrder, shape, table } from '../support/hash-table-checks';
import { watchPageErrors } from '../support/page-errors';
import { VisualiserStageView, WIDE } from '../support/stage-playback';

/**
 * Quadratic probing (`q…` links) and double hashing (`d…` links) at /visualiser/hash-tables
 * (section 28 of docs/structs-compiler.md, and behaviours 6 to 11 of docs/hash-table-v2.md). Both keep v1's buckets, pointer, DEL
 * tombstones and wrap arc; only the probe sequence and the C code change:
 * - quadratic probe i is (h + i²) % 11, so from bucket 0 it visits 0, 1, 4, 9, 5, 3, 3, 5, 9, 4, 1
 *   and reports "Table is full" after 11 probes, even with empty buckets left;
 * - double hashing adds `int step = 7 - (key % 7);` as its own step and probes (h + i·step) % 11.
 * The wrap arc shows on a probe that lands left of the bucket probed before, and hides otherwise.
 * Links shared before v2 (`s…`, `empty`, plain keys) still open as linear probing.
 *
 * Tables used here:
 * - Q_COLLIDE, q0011----2244------33--: 0, 11, 22, 44, 33 (all hash to 0) in 0, 1, 4, 5, 9.
 * - Q_FULL, q0011--552244------33--: Q_COLLIDE plus 55 in 3; empty buckets 2, 6, 7, 8, 10.
 * - Q_DEL, q00xx----22------------: 0 in 0, DEL in 1, 22 in 4.
 * - D_HOP, d--12--------06--------: 12 in 1, 6 in 6. 23 hashes to 1 with step 5.
 * - D_DEL, d00----xx----11--------: 0 in 0, DEL in 3, 11 in 6. 11 and 88 hash to 0 with step 3.
 */

const Q_COLLIDE = 'q0011----2244------33--';
const Q_FULL = 'q0011--552244------33--';
const Q_DEL = 'q00xx----22------------';
const D_HOP = 'd--12--------06--------';
const D_DEL = 'd00----xx----11--------';
const EMPTY_TAIL = '-'.repeat(22);

const LINEAR_PROBE = 'int idx = (start + i) % ht->size;';
const QUADRATIC_PROBE = 'int idx = (start + i * i) % ht->size;';
const DOUBLE_PROBE = 'int idx = (start + i * step) % ht->size;';
const STEP_LINE = 'int step = 7 - (key % 7);';
const OCCUPIED = /state\[idx\] == OCCUPIED/;
const EMPTY = /state\[idx\] == EMPTY/;

const show = (value: unknown) => JSON.stringify(value);
const pointers = (steps: HashTableState[]) => steps.map((step) => step.pointer.under);
const wraps = (steps: HashTableState[]) => steps.map((step) => step.wrapShown);
const lines = (steps: HashTableState[]) => steps.map((step) => step.codeLine);
const pathOf = async (link: Promise<string>) => new URL(await link).pathname;

/** Behaviour 9: a search, delete and colliding insert that each probe past a DEL. */
const PAST_TOMBSTONES: { name: string; link: string; start: FilledBuckets; key: number; home: number; probes: number[]; del: number; insert: number; later: number[] }[] = [
  {
    name: 'quadratic',
    link: Q_DEL,
    start: { 0: 0, 1: 'DEL', 4: 22 },
    key: 22,
    home: 4,
    probes: [0, 1, 4],
    del: 1,
    insert: 44,
    later: [4, 9],
  },
  {
    name: 'double hashing',
    link: D_DEL,
    start: { 0: 0, 3: 'DEL', 6: 11 },
    key: 11,
    home: 6,
    probes: [0, 3, 6],
    del: 3,
    insert: 88,
    later: [6, 9],
  },
];

/** Behaviour 10: a link, the insert run on it, the link Copy link then gives, and a search only that strategy finds. */
const SHARED: { name: string; link: string; start: FilledBuckets; insert: number; copied: string; after: FilledBuckets; search: number; probes: number[]; probe: string }[] = [
  {
    name: 'quadratic',
    link: Q_DEL,
    start: { 0: 0, 1: 'DEL', 4: 22 },
    insert: 44,
    copied: 'q0044----22------------',
    after: { 0: 0, 1: 44, 4: 22 },
    search: 22,
    probes: [0, 1, 4],
    probe: QUADRATIC_PROBE,
  },
  {
    name: 'double hashing',
    link: D_DEL,
    start: { 0: 0, 3: 'DEL', 6: 11 },
    insert: 88,
    copied: 'd00----88----11--------',
    after: { 0: 0, 3: 88, 6: 11 },
    search: 11,
    probes: [0, 3, 6],
    probe: DOUBLE_PROBE,
  },
];

/** Behaviour 10: where a run is paused for the theme switch, and what it shows there. */
const THEMED: { name: string; link: string; key: number; presses: number; at: string; pointer: number | null; wrap: boolean; probe: string; end: FilledBuckets }[] = [
  { name: 'quadratic', link: Q_COLLIDE, key: 55, presses: 6, at: 'probing 5 after 9', pointer: 5, wrap: true, probe: QUADRATIC_PROBE, end: { 0: 0, 1: 11, 3: 55, 4: 22, 5: 44, 9: 33 } },
  { name: 'double hashing', link: D_HOP, key: 23, presses: 2, at: 'the second hash', pointer: null, wrap: false, probe: DOUBLE_PROBE, end: { 0: 23, 1: 12, 6: 6 } },
];

test.describe('hash table with quadratic probing and double hashing', () => {
  test('Quadratic: insert probes h, h+1, h+4, h+9, … around the table', async ({ visualiser, hashTable }) => {
    const ctx = `/visualiser/hash-tables/${Q_COLLIDE}, insert(55): 55 % 11 = 0, probing 0, 1, 4, 9, 5, then the empty bucket 3`;
    await visualiser.open('hash-tables', Q_COLLIDE);
    const start = await hashTable.settled(`/visualiser/hash-tables/${Q_COLLIDE}`);
    expect(describeSlots(start.slots), `/visualiser/hash-tables/${Q_COLLIDE}: the buckets`).toBe(table({ 0: 0, 1: 11, 4: 22, 5: 44, 9: 33 }));

    await visualiser.runToEnd('insert', 55);
    const end = await hashTable.settled(`${ctx}, at the end`);
    expect(describeSlots(end.slots), `${ctx}, at the end: the buckets`).toBe(table({ 0: 0, 1: 11, 3: 55, 4: 22, 5: 44, 9: 33 }));
    expect(end.lit, `${ctx}, at the end: the bucket 55 was placed in`).toEqual([3]);
    expect(end.narration, `${ctx}, at the end: the code panel`).toEqual({ title: 'Insert 55', body: FINISHED });
    const code = await visualiser.codeLines();
    expect(code, `${ctx}: the C code should compute the probe as "${QUADRATIC_PROBE}"`).toContain(QUADRATIC_PROBE);
    expect(code, `${ctx}: the C code should not use linear probing's "${LINEAR_PROBE}"`).not.toContain(LINEAR_PROBE);

    const steps = await hashTable.stepThrough(ctx);
    expect(pointers(steps), `${ctx}: the bucket the pointer sat under after each Next step (hash, 6 probes, place)`).toEqual([null, 0, 1, 4, 9, 5, 3, 3]);
    expect(
      wraps(steps),
      `${ctx}: whether the wrap arc shows after each Next step: hidden on 0, 1, 4, 9 (moving right), shown on 9 → 5 and 5 → 3 (moving left), hidden at place`,
    ).toEqual([false, false, false, false, false, true, true, false]);
    expect(lines(steps), `${ctx}: the highlighted C line after each Next step`).toEqual([
      expect.stringMatching(/key % ht->size/),
      ...[0, 1, 4, 9, 5].map(() => expect.stringMatching(OCCUPIED)),
      expect.stringMatching(EMPTY),
      expect.stringMatching(/keys\[target\] = key/),
    ]);
  });

  test('Quadratic: an insert can report "Table full" while empty buckets remain', async ({ visualiser, hashTable }) => {
    const ctx = `/visualiser/hash-tables/${Q_FULL}, insert(66): 66 % 11 = 0, and every bucket 0 + i² reaches is full`;
    const before = table({ 0: 0, 1: 11, 3: 55, 4: 22, 5: 44, 9: 33 });
    await visualiser.open('hash-tables', Q_FULL);
    await hashTable.settled(`/visualiser/hash-tables/${Q_FULL}`);
    await visualiser.runToEnd('insert', 66);
    const end = await hashTable.settled(`${ctx}, at the end`);
    expect(describeSlots(end.slots), `${ctx}, at the end: the buckets should be unchanged`).toBe(before);
    expect(
      end.slots.filter((slot) => slot.kind === 'empty').map((slot) => slot.index),
      `${ctx}, at the end: the buckets still empty (66 never reached them)`,
    ).toEqual([2, 6, 7, 8, 10]);
    expect(end.codeLine, `${ctx}, at the end: the highlighted C line`).toMatch(/Table is full/);
    expect(end.lit, `${ctx}, at the end: no bucket lit`).toEqual([]);
    expectPointer(end, null, `${ctx}, at the end`);

    const steps = await hashTable.stepThrough(ctx);
    expect(
      pointers(steps),
      `${ctx}: the bucket the pointer sat under after each Next step (hash, 11 probes, table full), bucket 3 twice in a row`,
    ).toEqual([null, 0, 1, 4, 9, 5, 3, 3, 5, 9, 4, 1, null]);
    expect(
      wraps(steps),
      `${ctx}: whether the wrap arc shows after each Next step: shown on 9 → 5, 5 → 3, 9 → 4 and 4 → 1; hidden on 3 → 3, 3 → 5, 5 → 9 and at table full`,
    ).toEqual([false, false, false, false, false, true, true, false, false, false, true, true, false]);
  });

  test('Double hashing: insert probes in steps of h₂(k)', async ({ visualiser, hashTable }) => {
    const ctx = `/visualiser/hash-tables/${D_HOP}, insert(23): h1 = 23 % 11 = 1, h2 = 7 - 23 % 7 = 5, probing 1, 6, then the empty bucket 0`;
    await visualiser.open('hash-tables', D_HOP);
    await hashTable.settled(`/visualiser/hash-tables/${D_HOP}`);
    await visualiser.runToEnd('insert', 23);
    const end = await hashTable.settled(`${ctx}, at the end`);
    expect(describeSlots(end.slots), `${ctx}, at the end: the buckets`).toBe(table({ 0: 23, 1: 12, 6: 6 }));
    expect(end.lit, `${ctx}, at the end: the bucket 23 was placed in`).toEqual([0]);
    const code = await visualiser.codeLines();
    expect(code, `${ctx}: the C code should compute the second hash`).toContain(STEP_LINE);
    expect(code, `${ctx}: the C code should compute the probe as "${DOUBLE_PROBE}"`).toContain(DOUBLE_PROBE);

    const steps = await hashTable.stepThrough(ctx);
    expect(lines(steps), `${ctx}: the highlighted C line after each Next step (hash, second hash, 3 probes, place)`).toEqual([
      'int start = key % ht->size;',
      STEP_LINE,
      expect.stringMatching(OCCUPIED),
      expect.stringMatching(OCCUPIED),
      expect.stringMatching(EMPTY),
      expect.stringMatching(/keys\[target\] = key/),
    ]);
    expect(pointers(steps), `${ctx}: the bucket the pointer sat under after each Next step (hidden for both hashes)`).toEqual([null, null, 1, 6, 0, 0]);
    expect(steps.slice(0, 2).map((step) => step.lit), `${ctx}: lit buckets at the two hash steps`).toEqual([[], []]);
    expect(wraps(steps), `${ctx}: whether the wrap arc shows after each Next step: only on 6 → 0`).toEqual([false, false, false, false, true, false]);
  });

  for (const s of PAST_TOMBSTONES) {
    test(`Quadratic and double hashing: search and delete step past tombstones, as linear does (${s.name})`, async ({ visualiser, hashTable }) => {
      const ctx = `/visualiser/hash-tables/${s.link} (${s.name}, DEL in bucket ${s.del})`;
      await visualiser.open('hash-tables', s.link);
      const opened = await hashTable.settled(ctx);
      expect(describeSlots(opened.slots), `${ctx}: the buckets`).toBe(table(s.start));
      expect(opened.slots[s.del].border, `${ctx}: bucket ${s.del}'s border should be dashed (DEL)`).toBe('dashed');

      const search = `${ctx}, search(${s.key})`;
      await visualiser.runToEnd('search', s.key);
      const found = await hashTable.settled(search);
      expect(found.lit, `${search}: probing ${show(s.probes)} past the DEL, ${s.key} is found in bucket ${s.home}`).toEqual([s.home]);
      expect(found.codeLine, `${search}, at the end: the highlighted C line`).toBe('return true;');
      expect(probeOrder(await hashTable.stepThrough(search)), `${search}: buckets the pointer sat under, in order`).toEqual(s.probes);

      const deleting = `${ctx}, search(${s.key}), delete(${s.key})`;
      await visualiser.runToEnd('delete', s.key);
      const deleted = await hashTable.settled(deleting);
      expect(describeSlots(deleted.slots), `${deleting}: the buckets`).toBe(table({ ...s.start, [s.home]: 'DEL' as const }));
      expect(deleted.slots[s.home].border, `${deleting}: bucket ${s.home}'s border should be dashed (DEL)`).toBe('dashed');
      expect(deleted.lit, `${deleting}, at the end: the deleted bucket`).toEqual([s.home]);

      const reuse = `${deleting}, insert(${s.insert}): same probes, so the first DEL (bucket ${s.del}) is reused`;
      await visualiser.runToEnd('insert', s.insert);
      const end = await hashTable.settled(reuse);
      expect(describeSlots(end.slots), `${reuse}: the buckets`).toBe(table({ ...s.start, [s.del]: s.insert, [s.home]: 'DEL' as const }));
      expect(end.slots[s.del].border, `${reuse}: bucket ${s.del}'s border should be solid once it holds ${s.insert}`).toBe('solid');
      expect(end.lit, `${reuse}, at the end: the bucket ${s.insert} was placed in`).toEqual([s.del]);
      const steps = await hashTable.stepThrough(reuse);
      expect(
        s.later.map((probed) => steps.find((step) => step.pointer.under === probed)?.lit),
        `${reuse}: lit buckets while probing ${show(s.later)}, past the first DEL: the remembered DEL in ${s.del} and the probed bucket`,
      ).toEqual(s.later.map((probed) => [s.del, probed].sort((a, b) => a - b)));
    });
  }

  for (const s of SHARED) {
    test(`Quadratic and double hashing: share links open the same table (${s.name})`, async ({ visualiser, hashTable }) => {
      const ctx = `/visualiser/hash-tables/${s.link} (${s.name})`;
      await visualiser.open('hash-tables', s.link);
      const opened = await hashTable.settled(ctx);
      expect(describeSlots(opened.slots), `${ctx}: the buckets, DEL included`).toBe(table(s.start));
      expect(await pathOf(visualiser.copyLink()), `${ctx}, Copy link straight away: the path keeps the ${s.link[0]} prefix`).toBe(`/visualiser/hash-tables/${s.link}`);

      const run = `${ctx}, insert(${s.insert}), Copy link`;
      await visualiser.runToEnd('insert', s.insert);
      const copied = await pathOf(visualiser.copyLink());
      expect(copied, `${run}: the path (${s.link[0]}, then -- empty, xx DEL or two digits per bucket)`).toBe(`/visualiser/hash-tables/${s.copied}`);

      const reopened = `opening ${copied}`;
      await visualiser.open('hash-tables', s.copied);
      expect(describeSlots((await hashTable.settled(reopened)).slots), `${reopened}: the buckets`).toBe(table(s.after));
      await visualiser.runToEnd('search', s.search);
      expect((await hashTable.settled(`${reopened}, search(${s.search})`)).codeLine, `${reopened}, search(${s.search}): found`).toBe('return true;');
      expect(await visualiser.codeLines(), `${reopened}, search(${s.search}): the C code is ${s.name}'s`).toContain(s.probe);
      expect(
        probeOrder(await hashTable.stepThrough(`${reopened}, search(${s.search})`)),
        `${reopened}, search(${s.search}): buckets the pointer sat under, in order, probing with ${s.name}`,
      ).toEqual(s.probes);
    });
  }

  test('Quadratic and double hashing: share links open the same table (empty q and d tables)', async ({ visualiser, hashTable }) => {
    const empties: { link: string; copied: string; placed: FilledBuckets }[] = [
      { link: `q${EMPTY_TAIL}`, copied: 'q0011----22------------', placed: { 0: 0, 1: 11, 4: 22 } },
      { link: `d${EMPTY_TAIL}`, copied: 'd00----11----22--------', placed: { 0: 0, 3: 11, 6: 22 } },
    ];
    for (const s of empties) {
      const ctx = `/visualiser/hash-tables/${s.link}`;
      await visualiser.open('hash-tables', s.link);
      expect(describeSlots((await hashTable.settled(ctx)).slots), `${ctx}: the buckets`).toBe(table({}));
      expect(await pathOf(visualiser.copyLink()), `${ctx}, Copy link: an empty ${s.link[0]} table keeps its prefix, not 'empty'`).toBe(`/visualiser/hash-tables/${s.link}`);
      for (const key of [0, 11, 22]) await visualiser.runToEnd('insert', key);
      const run = `${ctx}, insert(0), insert(11), insert(22)`;
      expect(describeSlots((await hashTable.settled(run)).slots), `${run}: 0, 11 and 22 all hash to 0`).toBe(table(s.placed));
      expect(await pathOf(visualiser.copyLink()), `${run}, Copy link`).toBe(`/visualiser/hash-tables/${s.copied}`);
    }
  });

  for (const { strategy, name, link, probe, placed } of [
    { strategy: 'quadratic', name: 'quadratic', link: Q_COLLIDE, probe: QUADRATIC_PROBE, placed: { 0: 0, 1: 11, 4: 22 } },
    { strategy: 'double', name: 'double hashing', link: D_HOP, probe: DOUBLE_PROBE, placed: { 0: 0, 3: 11, 6: 22 } },
  ] as const) {
    test(`Clear and New keep the strategy of a ${name} table, as its share link shows`, async ({ visualiser, hashTable }) => {
      const cleared = `/visualiser/hash-tables/${link}, Clear`;
      await visualiser.open('hash-tables', link);
      await hashTable.settled(`/visualiser/hash-tables/${link}`);
      await visualiser.clear();
      expect(describeSlots((await hashTable.settled(cleared)).slots), `${cleared}: the buckets`).toBe(table({}));
      expect(await pathOf(visualiser.copyLink()), `${cleared}, Copy link: an empty table of the same strategy`).toBe(`/visualiser/hash-tables/${hashTableLink({}, strategy)}`);
      for (const key of [0, 11, 22]) await visualiser.runToEnd('insert', key);
      const filled = `${cleared}, insert(0), insert(11), insert(22)`;
      expect(describeSlots((await hashTable.settled(filled)).slots), `${filled}: where ${name} puts them`).toBe(table(placed));

      const made = `${cleared} again, New hash table`;
      await visualiser.clear();
      await visualiser.createNew();
      await expect.poll(async () => keysOf(await hashTable.slots()).length, { message: `${made}: keys should be drawn` }).toBeGreaterThan(0);
      const { slots } = await hashTable.settled(made);
      expectGeneratedTable(slots, made, strategy);
      const drawn = Object.fromEntries(slots.filter((slot) => slot.kind === 'occupied').map((slot) => [slot.index, Number(slot.value)]));
      expect(await pathOf(visualiser.copyLink()), `${made}, Copy link: ${describeSlots(slots)} with the letter of ${name}`).toBe(`/visualiser/hash-tables/${hashTableLink(drawn, strategy)}`);
      await visualiser.runToEnd('search', 50);
      expect(await visualiser.codeLines(), `${made}, search(50): the C code is still ${name}'s`).toContain(probe);
    });
  }

  test.describe('theme', () => {
    test.use({ colorScheme: 'light', viewport: WIDE });

    for (const s of THEMED) {
      test(`Quadratic and double hashing: share links open the same table, and a theme switch keeps the strategy mid-run (${s.name})`, async ({ page, visualiser, hashTable }) => {
        const ctx = `/visualiser/hash-tables/${s.link} (${s.name}), insert(${s.key}), Back to the start, Next step x${s.presses} (${s.at})`;
        const view = new VisualiserStageView(page);
        const loggedErrors = watchPageErrors(page);
        await visualiser.open('hash-tables', s.link);
        await hashTable.settled(`/visualiser/hash-tables/${s.link}`);
        await visualiser.runToEnd('insert', s.key);
        await hashTable.transport.rewind();
        const mid: HashTableState[] = [];
        for (let i = 1; i <= s.presses; i += 1) mid.push(await hashTable.nextStep(`${ctx}, Next step ${i}`));
        const before = mid[mid.length - 1];
        expectPointer(before, s.pointer, `${ctx}, in light`);
        expect(before.wrapShown, `${ctx}, in light: the wrap arc`).toBe(s.wrap);

        await view.switchTheme('dark', ctx);
        const after = await hashTable.settled(`${ctx}, switched light to dark`);
        expect(shape(after), `${ctx}, switched light to dark: the run should stay at the same step`).toEqual(shape(before));
        expect(after.wrapShown, `${ctx}, switched light to dark: the wrap arc`).toBe(s.wrap);
        expect(await visualiser.codeLines(), `${ctx}, switched light to dark: the C code is still ${s.name}'s`).toContain(s.probe);

        await hashTable.transport.play();
        await expect
          .poll(() => hashTable.transport.roundedProgress(ctx), { timeout: 30_000, message: `${ctx}, switched, then Play: Animation progress should reach 100` })
          .toBe(100);
        const end = await hashTable.settled(`${ctx}, switched, played to the end`);
        expect(describeSlots(end.slots), `${ctx}, switched, played to the end: ${s.key} placed by ${s.name}`).toBe(table(s.end));
        expect(await pathOf(visualiser.copyLink()), `${ctx}, switched, played to the end, Copy link: the prefix`).toMatch(new RegExp(`^/visualiser/hash-tables/${s.link[0]}`));
        expect(loggedErrors(), `${ctx}: console errors and uncaught page errors through the run and the theme switch`).toEqual([]);
      });
    }
  });

  test('Links shared before v2 still open as linear probing', async ({ visualiser, hashTable }) => {
    const tombstone = '/visualiser/hash-tables/s--12xx34-------------- (DEL in bucket 2)';
    await visualiser.open('hash-tables', 's--12xx34--------------');
    expect(describeSlots((await hashTable.settled(tombstone)).slots), `${tombstone}: the buckets`).toBe(table({ 1: 12, 2: 'DEL', 3: 34 }));
    await visualiser.runToEnd('insert', 45);
    const reused = `${tombstone}, insert(45): 45 % 11 = 1, probing 1, 2 (DEL), 3, 4, reusing bucket 2`;
    expect(describeSlots((await hashTable.settled(reused)).slots), `${reused}: the buckets`).toBe(table({ 1: 12, 2: 45, 3: 34 }));
    expect(await visualiser.codeLines(), `${reused}: the C code is linear probing's`).toContain(LINEAR_PROBE);
    expect(probeOrder(await hashTable.stepThrough(reused)), `${reused}: buckets the pointer sat under, in order, ending back at 2 to place 45`).toEqual([1, 2, 3, 4, 2]);
    expect(await pathOf(visualiser.copyLink()), `${reused}, Copy link`).toBe('/visualiser/hash-tables/s--124534--------------');

    const empty = '/visualiser/hash-tables/empty';
    await visualiser.open('hash-tables', 'empty');
    expect(describeSlots((await hashTable.settled(empty)).slots), `${empty}: the buckets`).toBe(table({}));
    expect(await pathOf(visualiser.copyLink()), `${empty}, Copy link`).toBe('/visualiser/hash-tables/empty');
    for (const key of [0, 11, 22]) await visualiser.runToEnd('insert', key);
    const packed = `${empty}, insert(0), insert(11), insert(22): linear probing packs them in 0, 1, 2`;
    expect(describeSlots((await hashTable.settled(packed)).slots), `${packed}: the buckets`).toBe(table({ 0: 0, 1: 11, 2: 22 }));
    expect(await visualiser.codeLines(), `${packed}: the C code is linear probing's`).toContain(LINEAR_PROBE);
    expect(await pathOf(visualiser.copyLink()), `${packed}, Copy link`).toBe('/visualiser/hash-tables/s001122----------------');

    const keys = '/visualiser/hash-tables/122334 (plain keys, inserted in order)';
    await visualiser.open('hash-tables', [12, 23, 34]);
    expect(describeSlots((await hashTable.settled(keys)).slots), `${keys}: 12, 23, 34 all hash to 1`).toBe(table({ 1: 12, 2: 23, 3: 34 }));
    await visualiser.runToEnd('search', 45);
    const missing = `${keys}, search(45): linear probing 1, 2, 3, then the empty bucket 4`;
    expect(await visualiser.codeLines(), `${missing}: the C code is linear probing's`).toContain(LINEAR_PROBE);
    expect(probeOrder(await hashTable.stepThrough(missing)), `${missing}: buckets the pointer sat under, in order`).toEqual([1, 2, 3, 4]);
    expect(await pathOf(visualiser.copyLink()), `${keys}, search(45), Copy link`).toBe('/visualiser/hash-tables/s--122334--------------');
  });
});
