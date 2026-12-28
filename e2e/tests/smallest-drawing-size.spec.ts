import { test, expect } from '../support/visualiser-test';
import { chainLink, keysOfChains, type FilledChains } from '../support/hash-table-chains';
import { describeBucket0, describeScreenGeometry, workOutOfView } from '../support/hash-table-chaining-page';
import { LONG_LIST } from '../support/list-runs';
import { StageGeometry, type PlacedNode } from '../support/stage-geometry';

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

const SCREENS = [
  { name: 'a 390x844 phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  { name: 'a 1440x900 laptop', use: { viewport: { width: 1440, height: 900 } } },
];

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
      const end = (await stage.settled(appended)).nodes;
      expect(end.map((node) => node.value), `${appended}: the nodes drawn, left to right`).toEqual([...LONG_LIST, 40]);
      expect(tooNarrow(end), `${appended}: nodes narrower than ${MIN_NODE_WIDTH}px`).toEqual([]);
      expect(end.at(-1)?.inside, `${appended}: whether the new last node, 40, is still inside the stage`).toBe(true);
    });
  });
}
