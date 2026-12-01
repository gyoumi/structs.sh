import { test, expect } from '../support/test';
import { FINISHED } from '../support/hash-table-checks';
import {
  chainLines,
  describeBucket0,
  describeChains,
  describeOnScreen,
  layoutProblems,
  markerUnder,
  overlapProblems,
  type ChainedTableState,
} from '../support/hash-table-chains';
import { watchPageErrors } from '../support/page-errors';

/**
 * Separate chaining at /visualiser/hash-tables/c… (docs/hash-table-v2.md, behaviours 1 to 5 and
 * step 1c). A `c` link is `c`, then the 11 buckets joined by `-`, each bucket its keys as two digits
 * in chain order. Buckets sit in a column and each chain runs right from its bucket, as a row of
 * the linked list visualiser, with `curr` (and in delete, `prev`) under the node being looked at.
 *
 * Tables used here:
 * - PAIR, c-1223---------: 12 → 23 in bucket 1.
 * - BUSY, c001122-122334-1324--------: 0 → 11 → 22 in bucket 0, 12 → 23 → 34 in bucket 1 and
 *   13 → 24 in bucket 2, so bucket 1's markers and delete arc have full rows above and below.
 * - THREE, c-122334-02--041526------: 12 → 23 → 34 in bucket 1, 2 in bucket 2, 4 → 15 → 26 in 4.
 * - TALL, c001122-122334-1324-------09203142-1021: BUSY, plus 9 → 20 → 31 → 42 in bucket 9 and
 *   10 → 21 in bucket 10.
 *
 * The stage follows the active row (step 1c): nodes are never drawn narrower than 24.33px, and a
 * table too big for the stage at that size pans up and down to keep curr in view, starting from
 * bucket 0.
 */

const PAIR = 'c-1223---------';
const BUSY = 'c001122-122334-1324--------';
const THREE = 'c-122334-02--041526------';
const BUSY_CHAINS = { 0: [0, 11, 22], 1: [12, 23, 34], 2: [13, 24] };
/** BUSY plus 9 → 20 → 31 → 42 in bucket 9 and 10 → 21 in bucket 10, so a search walks a low row. */
const TALL = 'c001122-122334-1324-------09203142-1021';
/** The narrowest a node may be drawn on screen: 24.33px, as in a 6-node list on a 390px phone. */
const READABLE = 24;

const HASH = 'int i = key % ht->size;';

const currs = (steps: ChainedTableState[]) => steps.map((step) => markerUnder(step, 'curr'));
const prevs = (steps: ChainedTableState[]) => steps.map((step) => markerUnder(step, 'prev'));
const lines = (steps: ChainedTableState[]) => steps.map((step) => step.codeLine);
const overlapsAt = (steps: ChainedTableState[], row: number) =>
  steps.flatMap((step, i) => overlapProblems(step, row).map((problem) => `step ${i + 1}: ${problem}`));

test.describe('hash table with separate chaining', () => {
  test('Chaining: insert appends the key to the end of its bucket\'s chain', async ({ hashChains: chains, visualiser }) => {
    const ctx = `/visualiser/hash-tables/${PAIR}`;
    await visualiser.open('hash-tables', PAIR);
    const opened = await chains.settled(ctx);
    expect(describeChains(opened), `${ctx}: each bucket's shown keys, left to right`).toEqual(chainLines({ 1: [12, 23] }));
    expect(layoutProblems(opened), `${ctx}: buckets in a column with their numbers left, chains running right level with them`).toEqual([]);

    const run = `${ctx}, insert(34): 34 % 11 = 1, walks 12 and 23, then links 34 after 23`;
    await visualiser.runToEnd('insert', 34);
    const end = await chains.settled(`${run}, at the end`);
    expect(describeChains(end), `${run}, at the end: the chains`).toEqual(chainLines({ 1: [12, 23, 34] }));
    expect(layoutProblems(end), `${run}, at the end: where the chains are drawn`).toEqual([]);
    expect(end.narration, `${run}, at the end: the code panel's narration`).toEqual({ title: 'Insert 34', body: FINISHED });

    const steps = await chains.stepThrough(run);
    expect(lines(steps), `${run}: the C line after each Next step`).toEqual([HASH, 'if (curr->key == key) {', 'if (curr->key == key) {', 'last->next = new;']);
    expect(currs(steps).slice(0, 3), `${run}: the node curr sits under after steps 1 to 3 (bucket#position)`).toEqual(['hidden', '1#0', '1#1']);
    expect(
      steps.map((step) => describeChains(step)[1]),
      `${run}: bucket 1's chain after each Next step (34 appears only at the last)`,
    ).toEqual(['1: 12 → 23', '1: 12 → 23', '1: 12 → 23', '1: 12 → 23 → 34']);

    const empty = `${ctx}, insert(34), insert(5): 5 goes into the empty bucket 5`;
    await visualiser.runToEnd('insert', 5);
    const into = await chains.settled(`${empty}, at the end`);
    expect(describeChains(into), `${empty}, at the end: the chains`).toEqual(chainLines({ 1: [12, 23, 34], 5: [5] }));
    expect(into.codeLine, `${empty}, at the end: the C line`).toBe('ht->chains[i] = new;');
    expect(layoutProblems(into), `${empty}, at the end: where the chains are drawn, bucket 5's arrow shown`).toEqual([]);
  });

  test('Chaining: inserting a key already in the chain changes nothing', async ({ hashChains: chains, visualiser }) => {
    const ctx = `/visualiser/hash-tables/${PAIR}`;
    await visualiser.open('hash-tables', PAIR);
    for (const [key, position] of [
      [23, 1],
      [12, 0],
    ] as const) {
      const run = `${ctx}, insert(${key}): ${key} is already node ${position} of bucket 1`;
      await visualiser.runToEnd('insert', key);
      const end = await chains.settled(`${run}, at the end`);
      expect(describeChains(end), `${run}, at the end: the chains should be unchanged`).toEqual(chainLines({ 1: [12, 23] }));
      expect(layoutProblems(end), `${run}, at the end: where the chains are drawn`).toEqual([]);
      expect(end.codeLine, `${run}, at the end: the C line`).toBe('return;');
      expect(markerUnder(end, 'curr'), `${run}, at the end: curr should stay under the node holding ${key}`).toBe(`1#${position}`);
      expect(end.buckets.filter((b) => b.lit).map((b) => b.index), `${run}, at the end: the lit bucket`).toEqual([1]);
      expect(end.narration, `${run}, at the end: the code panel's narration`).toEqual({ title: `Insert ${key}`, body: FINISHED });
    }
  });

  test('Chaining: search walks the chain with `curr` and finds the key, or reaches the end', async ({ hashChains: chains, visualiser }) => {
    const ctx = `/visualiser/hash-tables/${BUSY}`;
    await visualiser.open('hash-tables', BUSY);
    const opened = await chains.settled(ctx);
    expect(describeChains(opened), `${ctx}: the chains`).toEqual(chainLines(BUSY_CHAINS));

    const found = `${ctx}, search(34): walks 12, 23, then finds 34`;
    await visualiser.runToEnd('search', 34);
    const steps = await chains.stepThrough(found);
    expect(currs(steps), `${found}: the node curr sits under after each Next step (bucket#position)`).toEqual(['hidden', '1#0', '1#1', '1#2', '1#2']);
    expect(lines(steps), `${found}: the C line after each Next step`).toEqual([HASH, 'if (curr->key == key) {', 'if (curr->key == key) {', 'if (curr->key == key) {', 'return true;']);
    expect(overlapsAt(steps, 1), `${found}: curr overlapping buckets 0 and 2's rows at any step`).toEqual([]);
    expect(describeChains(steps[steps.length - 1]), `${found}, at the end: the chains should be unchanged`).toEqual(chainLines(BUSY_CHAINS));

    const missed = `${ctx}, search(45): 45 % 11 = 1, walks 12, 23 and 34, then reaches the end`;
    await visualiser.runToEnd('search', 45);
    const missing = await chains.stepThrough(missed);
    expect(currs(missing), `${missed}: the node curr sits under after each Next step (hidden once it passes the end)`).toEqual(['hidden', '1#0', '1#1', '1#2', 'hidden']);
    expect(lines(missing), `${missed}: the C line after each Next step`).toEqual([HASH, 'if (curr->key == key) {', 'if (curr->key == key) {', 'if (curr->key == key) {', 'return false;']);
    expect(overlapsAt(missing, 1), `${missed}: curr overlapping buckets 0 and 2's rows at any step`).toEqual([]);
  });

  test('Chaining: delete unlinks the key\'s node, and the chain closes up', async ({ hashChains: chains, visualiser }) => {
    const ctx = `/visualiser/hash-tables/${BUSY}`;
    await visualiser.open('hash-tables', BUSY);

    const middle = `${ctx}, delete(23): walks 12, finds 23, links 12 to 34, frees 23`;
    await visualiser.runToEnd('delete', 23);
    const steps = await chains.stepThrough(middle);
    expect(lines(steps), `${middle}: the C line after each Next step`).toEqual([
      HASH,
      'while (curr != NULL && curr->key != key) {',
      'while (curr != NULL && curr->key != key) {',
      'prev->next = curr->next;',
      'free(curr);',
    ]);
    const walk = steps.slice(0, 3);
    expect({ curr: currs(walk), prev: prevs(walk) }, `${middle}: where curr and prev sit after steps 1 to 3`).toEqual({
      curr: ['hidden', '1#0', '1#1'],
      prev: ['hidden', 'hidden', '1#0'],
    });
    expect(overlapsAt(steps, 1), `${middle}: curr, prev and the unlink arc overlapping buckets 0 and 2's rows at any step`).toEqual([]);
    expect(
      steps.map((step) => describeChains(step)[1]),
      `${middle}: bucket 1's chain after each Next step (23 goes only when it is freed)`,
    ).toEqual(['1: 12 → 23 → 34', '1: 12 → 23 → 34', '1: 12 → 23 → 34', '1: 12 → 23 → 34', '1: 12 → 34']);
    const end = steps[steps.length - 1];
    expect({ curr: markerUnder(end, 'curr'), prev: markerUnder(end, 'prev') }, `${middle}, at the end: the markers`).toEqual({ curr: 'hidden', prev: 'hidden' });
    expect(layoutProblems(end), `${middle}, at the end: the chain closed up, 34 where 23 was`).toEqual([]);

    const firstNode = `${ctx}, delete(23), delete(12): bucket 1 points to 34`;
    await visualiser.runToEnd('delete', 12);
    const afterFirst = await chains.settled(`${firstNode}, at the end`);
    expect(describeChains(afterFirst), `${firstNode}, at the end: the chains`).toEqual(chainLines({ ...BUSY_CHAINS, 1: [34] }));
    expect(layoutProblems(afterFirst), `${firstNode}, at the end: the chain closed up`).toEqual([]);

    const only = `${ctx}, delete(23), delete(12), delete(34): bucket 1's only node`;
    await visualiser.runToEnd('delete', 34);
    const emptied = await chains.settled(`${only}, at the end`);
    expect(describeChains(emptied), `${only}, at the end: the chains`).toEqual(chainLines({ ...BUSY_CHAINS, 1: [] }));
    expect(layoutProblems(emptied), `${only}, at the end: bucket 1 empty, its arrow hidden`).toEqual([]);
    expect(emptied.codeLine, `${only}, at the end: the C line`).toBe('free(curr);');
  });

  test('Chaining: a share link opens the same chains', async ({ hashChains: chains, visualiser }) => {
    const ctx = `/visualiser/hash-tables/${THREE}`;
    const three = { 1: [12, 23, 34], 2: [2], 4: [4, 15, 26] };
    await visualiser.open('hash-tables', THREE);
    const opened = await chains.settled(ctx);
    expect(describeChains(opened), `${ctx}: the chains the link holds`).toEqual(chainLines(three));
    expect(layoutProblems(opened), `${ctx}: where the chains are drawn`).toEqual([]);
    expect(new URL(await visualiser.copyLink()).pathname, `${ctx}, Copy link straight away: the path`).toBe(`/visualiser/hash-tables/${THREE}`);

    const run = `${ctx}, insert(37), Copy link`;
    await visualiser.runToEnd('insert', 37);
    const link = new URL(await visualiser.copyLink());
    expect(link.pathname, `${run}: the path ('c', then each bucket's keys in chain order, joined by '-')`).toBe('/visualiser/hash-tables/c-122334-02--04152637------');

    await visualiser.open('hash-tables', link.pathname.split('/').pop());
    const reopened = await chains.settled(`${run}, then opening ${link.pathname}`);
    expect(describeChains(reopened), `opening ${link.pathname}: the chains`).toEqual(chainLines({ ...three, 4: [4, 15, 26, 37] }));
    expect(layoutProblems(reopened), `opening ${link.pathname}: where the chains are drawn`).toEqual([]);
    await visualiser.runToEnd('search', 37);
    const found = await chains.settled(`opening ${link.pathname}, search(37)`);
    expect(
      { codeLine: found.codeLine, curr: markerUnder(found, 'curr') },
      `opening ${link.pathname}, search(37): the restored table chains, so 37 is found as bucket 4's last node`,
    ).toEqual({ codeLine: 'return true;', curr: '4#3' });
  });

  test('Chaining: the narration names each operation, and stepping through logs no console errors', async ({ page, hashChains: chains, visualiser }) => {
    const loggedErrors = watchPageErrors(page);
    const ctx = `/visualiser/hash-tables/${BUSY}`;
    await visualiser.open('hash-tables', BUSY);
    for (const [command, key, title] of [
      ['insert', 45, 'Insert 45'],
      ['search', 23, 'Search 23'],
      ['delete', 12, 'Delete 12'],
    ] as const) {
      const run = `${ctx}, ${command}(${key})`;
      await visualiser.runToEnd(command, key);
      const steps = await chains.stepThrough(run);
      expect(
        steps.map((step) => step.narration.title),
        `${run}: the narration line under the code panel's "Code" heading after each Next step`,
      ).toEqual(steps.map(() => title));
    }
    expect(loggedErrors(), `${ctx}, insert(45), search(23), delete(12), each stepped through: console errors and uncaught page errors`).toEqual([]);
    expect(describeChains(await chains.settled(`${ctx}, after all three`)), `${ctx}, after all three: the chains`).toEqual(
      chainLines({ 0: [0, 11, 22], 1: [23, 34, 45], 2: [13, 24] }),
    );
  });

  for (const { name, viewport } of [
    { name: 'a 390x844 phone', viewport: { width: 390, height: 844 } },
    { name: 'a 1440x900 laptop', viewport: { width: 1440, height: 900 } },
  ]) {
    test.describe(`on ${name}`, () => {
      test.use({ viewport });

      test('Chaining: the stage follows the active row, with nodes at least 24px wide', async ({ hashChains: chains, visualiser }) => {
        const ctx = `/visualiser/hash-tables/${TALL} on ${name}`;
        await visualiser.open('hash-tables', TALL);
        await chains.settled(ctx);
        const rest = await chains.onScreen(`${ctx}, at rest`);
        expect(
          [describeBucket0(rest), describeOnScreen(rest, READABLE)],
          `${ctx}, at rest just after opening: the table starts from its top (bucket 0 in view), drawn no smaller than ${READABLE}px nodes`,
        ).toEqual(['bucket 0 in view', `nodes at least ${READABLE}px wide; curr hidden`]);

        const run = `${ctx}, search(42): 42 % 11 = 9, walks 9, 20, 31, then finds 42`;
        await visualiser.runToEnd('search', 42);
        await chains.transport.rewind();
        const seen: string[] = [];
        for (let i = 1; i <= 6; i += 1) {
          await chains.nextStep(`${run}, Next step ${i} from Back to the start`);
          seen.push(`step ${i}: ${describeOnScreen(await chains.onScreen(`${run}, Next step ${i}`), READABLE)}`);
        }
        expect(seen, `${run}: after each Next step, the nodes' on-screen width and whether curr is inside the stage's visible area`).toEqual([
          `step 1: nodes at least ${READABLE}px wide; curr hidden`,
          ...[2, 3, 4, 5, 6].map((i) => `step ${i}: nodes at least ${READABLE}px wide; curr inside the stage`),
        ]);
      });
    });
  }
});
