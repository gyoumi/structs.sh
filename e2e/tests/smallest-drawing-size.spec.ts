import { test, expect } from '../support/visualiser-test';
import { chainLink, keysOfChains, type FilledChains } from '../support/hash-table-chains';
import { describeBucket0, describeScreenGeometry, workOutOfView } from '../support/hash-table-chaining-page';
import { LONG_LIST } from '../support/list-runs';
import { StageGeometry, type PlacedNode } from '../support/stage-geometry';
import { panDuration, placesDuringPan, watchFirstStep } from '../support/stage-pan';
import type { TopicSlug } from '../support/topics';

/**
 * The smallest size a linked list and a hash table are drawn at ("A smallest size for lists and hash tables" in 11b, section
 * 28 of docs/structs-compiler.md): a node is never narrower than 24.33px. A drawing too big for the stage at that size is
 * panned, sideways and up and down, to keep the node or bucket being worked on in view, and at rest its top left shows
 * first. On a phone and on a laptop. The long list's own runs are in linked-list-long.spec.ts.
 *
 * WIDE_AND_TALL has a chain of nine at the bottom, 10 → 21 → … → 98 in bucket 10, and three in bucket 0, so a run on
 * bucket 10 has to pan down, and on a phone to the right too.
 */

const MIN_NODE_WIDTH = 24;
const BOTTOM = [10, 21, 32, 43, 54, 65, 76, 87, 98];
const WIDE_AND_TALL: FilledChains = { 0: [0, 11, 22], 10: BOTTOM };
const LINK = chainLink(WIDE_AND_TALL);

const tooNarrow = (nodes: PlacedNode[]) => nodes.filter((node) => node.width < MIN_NODE_WIDTH).map((node) => `${node.value}: ${node.width}px`);

/** The bucket, then each node of bucket 10 the walk is on, as workOutOfView names them. */
const walk = (nodes: number) => ['10', ...Array.from({ length: nodes }, (_, position) => `10#${position}`)];

/** Each run, with the bucket (`10`) or node (`10#3`) its steps work on, one a step. After the last, the settle step or free, only the bucket. */
const RUNS: { command: 'insert' | 'search' | 'delete'; key: number; start: FilledChains; at: string[]; what: string }[] = [
  { command: 'search', key: 98, start: WIDE_AND_TALL, at: [...walk(9), '10#8'], what: 'walks bucket 10 to its ninth node' },
  { command: 'insert', key: 98, start: { ...WIDE_AND_TALL, 10: BOTTOM.slice(0, 8) }, at: [...walk(8), '10#8'], what: 'appends a ninth node to bucket 10' },
  { command: 'delete', key: 98, start: WIDE_AND_TALL, at: [...walk(9), '10#7'], what: 'unlinks bucket 10’s ninth node from its eighth' },
];

const PHONE = { name: 'a 390x844 phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } };
const LAPTOP = { name: 'a 1440x900 laptop', use: { viewport: { width: 1440, height: 900 } } };
const SCREENS = [PHONE, LAPTOP];

for (const screen of SCREENS) {
  test.describe(`on ${screen.name}`, () => {
    test.use(screen.use);

    test('a chained table opens at its top left, with nodes at least 24px wide', async ({ visualiser, hashChains }) => {
      const ctx = `/visualiser/hash-tables/${LINK} on ${screen.name}, just opened`;
      await visualiser.open('hash-tables', LINK);
      const shot = await hashChains.screenGeometry(ctx);
      expect(shot.nodes, `${ctx}: the nodes drawn`).toHaveLength(keysOfChains(WIDE_AND_TALL).length);
      expect([describeBucket0(shot), describeScreenGeometry(shot, MIN_NODE_WIDTH)], `${ctx}: bucket 0 should be in view, and no node narrower than ${MIN_NODE_WIDTH}px`).toEqual([
        'bucket 0 in view',
        `nodes at least ${MIN_NODE_WIDTH}px wide; curr hidden`,
      ]);
    });

    for (const { command, key, start, at, what } of RUNS) {
      test(`${command} ${key} ${what}, which stays in view at every step`, async ({ visualiser, hashChains }) => {
        const link = chainLink(start);
        const ctx = `/visualiser/hash-tables/${link} on ${screen.name}, ${command}(${key}), which ${what}`;
        await visualiser.open('hash-tables', link);
        await visualiser.runToEnd(command, key);
        await hashChains.transport.rewind();
        const problems: string[] = [];
        for (const [i, worked] of at.entries()) {
          const step = `${ctx}, step ${i + 1} of ${at.length + 1}`;
          await hashChains.nextStep(step);
          const shot = await hashChains.screenGeometry(step);
          const narrow = shot.nodes.filter((node) => node.width < MIN_NODE_WIDTH).map((node) => `node ${node.key} is ${node.width}px wide`);
          problems.push(...[...narrow, ...workOutOfView(shot, worked)].map((problem) => `step ${i + 1}, working on ${worked}: ${problem}`));
        }
        expect(problems, `${ctx}: at every step, nodes at least ${MIN_NODE_WIDTH}px wide, and the bucket (10) or node (10#position) being worked on and curr wholly inside the stage; received what was not`).toEqual([]);
      });
    }

    test('a 20-node list opens at its head and ends an append at its new last node, with nodes at least 24px wide', async ({ page, visualiser }) => {
      const ctx = `/visualiser/linked-lists of ${LONG_LIST.length} nodes on ${screen.name}, just opened`;
      await visualiser.open('linked-lists', LONG_LIST);
      const stage = new StageGeometry(page);
      const { nodes } = await stage.settled(ctx);
      expect(nodes.map((node) => node.value), `${ctx}: the nodes drawn, left to right`).toEqual(LONG_LIST);
      expect(tooNarrow(nodes), `${ctx}: nodes narrower than ${MIN_NODE_WIDTH}px`).toEqual([]);
      expect(nodes[0].inside, `${ctx}: whether the head, ${LONG_LIST[0]}, is inside the stage`).toBe(true);
      expect(nodes.at(-1)?.inside, `${ctx}: whether the last node fits as well (it can't at this size, so the list has to pan)`).toBe(false);

      const appended = `${ctx}, then append(40) to its end`;
      await visualiser.runToEnd('append', 40);
      // The end keeps the place Skip was pressed at. Paused at the start, that is the new node's, however slowly the page runs.
      await visualiser.transport.rewind();
      await visualiser.transport.skipToEnd(appended);
      const end = (await stage.settled(appended)).nodes;
      expect(end.map((node) => node.value), `${appended}: the nodes drawn, left to right`).toEqual([...LONG_LIST, 40]);
      expect(tooNarrow(end), `${appended}: nodes narrower than ${MIN_NODE_WIDTH}px`).toEqual([]);
      expect(end.at(-1)?.inside, `${appended}: whether the new last node, 40, is still inside the stage`).toBe(true);
    });
  });
}

test.describe(`on ${PHONE.name}, after the stage has panned`, () => {
  test.use(PHONE.use);

  test('Clear shows the empty table from its top left', async ({ visualiser, hashChains }) => {
    const link = chainLink({ 10: [10] });
    const ctx = `/visualiser/hash-tables/${link} on ${PHONE.name}, search(10) to its end`;
    await visualiser.open('hash-tables', link);
    await visualiser.runToEnd('search', 10);
    const searched = await hashChains.screenGeometry(ctx);
    expect(describeBucket0(searched), `${ctx}: the stage should have panned down to bucket 10, past bucket 0, or this test checks nothing`).toContain('out of view');

    await visualiser.clear();
    const cleared = await hashChains.screenGeometry(`${ctx}, then Clear`);
    expect(cleared.nodes, `${ctx}, then Clear: the nodes drawn`).toEqual([]);
    expect(describeBucket0(cleared), `${ctx}, then Clear: the new, empty table should start at its top left, not where the last one was panned to`).toBe('bucket 0 in view');
  });

  test('at 5×, a node appended to a 40-node list is panned to smoothly, and in view before its step ends', async ({ page, visualiser }) => {
    const values = Array.from({ length: 40 }, (_, i) => i + 10);
    const ctx = `/visualiser/linked-lists of ${values.length} nodes on ${PHONE.name}, append(99) at 5×`;
    await page.clock.install();
    await visualiser.open('linked-lists', values);
    await visualiser.transport.setSpeed(5);
    const watched = await watchFirstStep(page, 99, () => visualiser.run('append', 99), ctx);
    const { pans, stepEndsAt } = watched;
    expect(
      placesDuringPan(watched).length,
      `${ctx}: frames of the first step with the stage part of the way there; it should glide, not jump. The drawing's left edge was ${watched.panFrom}px from the stage's before the run, then ${watched.panned.join(', ')}`,
    ).toBeGreaterThan(0);
    expect(
      pans.filter((pan) => pan.endsAt >= stepEndsAt),
      `${ctx}: the stage's pans that were not over before the first step was, ${stepEndsAt}ms after Run (received each one's start and end in ms after Run, and its two places). All its pans: ${JSON.stringify(pans)}`,
    ).toEqual([]);
    expect(
      watched.framesInside,
      `${ctx}: frames of the first step with the new node, 99, painted (at least half faded in) and wholly inside the stage. Of ${watched.panned.length} frames, the last had the node and stage from left to right at ${JSON.stringify(watched.last)}`,
    ).toBeGreaterThan(0);
  });
});

test.describe('on a laptop that becomes a phone', () => {
  test.use(LAPTOP.use);

  for (const { steps, at } of [
    { steps: 1, at: '10' },
    { steps: 8, at: '10#6' },
  ]) {
    test(`resizing at step ${steps} of a search keeps ${at} in view`, async ({ page, visualiser, hashChains }) => {
      const ctx = `/visualiser/hash-tables/${LINK} on ${LAPTOP.name}, search(98) paused at step ${steps}`;
      await visualiser.open('hash-tables', LINK);
      await visualiser.runToEnd('search', 98);
      await hashChains.transport.rewind();
      for (let step = 1; step <= steps; step += 1) await hashChains.nextStep(`${ctx}, Next step ${step}`);
      expect(workOutOfView(await hashChains.screenGeometry(ctx), at), `${ctx}: what the step works on, ${at}, before resizing; received what is out of view`).toEqual([]);

      await page.setViewportSize(PHONE.use.viewport);
      const resized = `${ctx}, then resized to ${PHONE.name}`;
      expect(workOutOfView(await hashChains.screenGeometry(resized), at), `${resized}: what the step works on, ${at}, and curr should be in view; received what is not`).toEqual([]);
    });
  }
});

test.describe('on a laptop resized to 1260x1300', () => {
  test.use(LAPTOP.use);

  test('resizing before an insert adds a tenth node leaves room for it', async ({ page, visualiser, hashChains }) => {
    const nine = [0, 11, 22, 33, 44, 55, 66, 77, 88];
    const link = chainLink({ 0: nine });
    const ctx = `/visualiser/hash-tables/${link} on ${LAPTOP.name}, insert(99) paused on 88, the ninth node`;
    await visualiser.open('hash-tables', link);
    await visualiser.runToEnd('insert', 99);
    await hashChains.transport.rewind();
    // The bucket, then its nine nodes.
    for (let step = 1; step <= 1 + nine.length; step += 1) await hashChains.nextStep(`${ctx}, Next step ${step}`);

    await page.setViewportSize({ width: 1260, height: 1300 });
    const resized = `${ctx}, then resized to 1260x1300`;
    const { nodes, visible, curr } = await hashChains.screenGeometry(resized);
    expect(nodes.map((node) => Number(node.key)), `${resized}: the nodes shown, 99 not being one yet`).toEqual(nine);
    const [eighth, ninth] = nodes.slice(-2);
    expect(curr && Math.abs((curr.left + curr.right) / 2 - (ninth.box.left + ninth.box.right) / 2) < ninth.width / 2, `${resized}: whether curr is under 88`).toBe(true);
    const tenthRight = Math.round(ninth.box.right + ninth.box.left - eighth.box.left);
    expect(tenthRight, `${resized}: the right edge of the tenth node's place, one node on from 88, should be inside the stage's visible area ${JSON.stringify(visible)}`).toBeLessThanOrEqual(visible.right + 1);
  });
});

test.describe('how long the stage takes to pan', () => {
  test.use(LAPTOP.use);

  const PANS: { topic: TopicSlug; data: number[] | string; speed: number; ms: number }[] = [
    { topic: 'linked-lists', data: [10, 20, 30], speed: 5, ms: 84 },
    { topic: 'linked-lists', data: [10, 20, 30], speed: 1, ms: 420 },
    { topic: 'linked-lists', data: [10, 20, 30], speed: 0.5, ms: 420 },
    { topic: 'hash-tables', data: LINK, speed: 5, ms: 84 },
    { topic: 'binary-search-trees', data: [20, 10, 30], speed: 5, ms: 420 },
  ];
  for (const { topic, data, speed, ms } of PANS) {
    test(`${topic} at ${speed}×: ${ms}ms`, async ({ page, visualiser }) => {
      const ctx = `/visualiser/${topic} at ${speed}×, after Zoom in`;
      await visualiser.open(topic, data);
      await visualiser.transport.setSpeed(speed);
      await new StageGeometry(page).clickZoomIn(ctx);
      await expect
        .poll(() => panDuration(page, ctx), { message: `${ctx}: the canvas's transition should take 420ms / speed above 1× on a topic with a smallest size, and 420ms otherwise` })
        .toBe(ms);
    });
  }
});
