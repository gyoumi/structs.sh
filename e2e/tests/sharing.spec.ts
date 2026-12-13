import { test, expect } from '../support/visualiser-test';
import { ADD_SEVEN, SHELL_RUNS } from '../support/shell-topics';
import type { TopicSlug } from '../support/topics';
import type { DetailedVisualiserPage } from '../support/visualiser-details';

const shared: { topic: TopicSlug; data: number[]; drawn: number[] }[] = [
  { topic: 'linked-lists', data: [10, 20, 30], drawn: [10, 20, 30] },
  { topic: 'binary-search-trees', data: [20, 10, 30], drawn: [10, 20, 30] },
  { topic: 'avl-trees', data: [10, 20, 30], drawn: [10, 20, 30] },
  { topic: 'sorting-algorithms', data: [30, 10, 20], drawn: [30, 10, 20] },
  // 12, 23 and 34 all hash to bucket 1, so linear probing puts them in buckets 1, 2 and 3.
  { topic: 'hash-tables', data: [12, 23, 34], drawn: [12, 23, 34] },
];

/** The link Copy link gives after each shared run: values two digits each, a tree's in pre-order. */
const copied: Record<string, string> = {
  'linked-lists': '/visualiser/linked-lists/10203040',
  'binary-search-trees': '/visualiser/binary-search-trees/20103025',
  'avl-trees': '/visualiser/avl-trees/20103025',
  'sorting-algorithms': '/visualiser/sorting-algorithms/102030',
};

/** 40 values, 10 to 49: more than New ever draws (12). Today a link has no limit, and all 40 are drawn. */
const FORTY = Array.from({ length: 40 }, (_, i) => 10 + i);

/**
 * Links a person could type or mangle, with what today's build draws for each (the same on every topic; a
 * tree draws its values in order). The segment is read two characters at a time with parseInt, dropping
 * pairs that aren't numbers and a last odd character. A link with no number in it draws random data.
 */
const oddLinks: { what: string; segment: string; drawn: number[] }[] = [
  { what: 'an odd number of digits (the last one is dropped)', segment: '12345', drawn: [12, 34] },
  { what: 'letters after digits (each pair is read up to its letter)', segment: '1a2b', drawn: [1, 2] },
  { what: 'letters before digits (that pair is dropped)', segment: 'ab12', drawn: [12] },
  { what: 'more values than New ever draws (all of them are drawn)', segment: FORTY.map(String).join(''), drawn: FORTY },
  { what: 'a minus sign (a negative value is drawn, though the boxes refuse one)', segment: '-1020', drawn: [-1, 2] },
];

test.describe('sharing', () => {
  for (const { topic, data, drawn } of shared) {
    test(`a ${topic} link opens with its data`, async ({ visualiser }) => {
      await visualiser.open(topic, data);
      await expect
        .poll(() => visualiser.values(), { message: `/visualiser/${topic}/${data.map((v) => String(v).padStart(2, '0')).join('')}: the values drawn, left to right` })
        .toEqual(drawn);
    });
  }

  for (const op of SHELL_RUNS) {
    test(`${op.topic}: a copied link reopens the data as it was after the operation`, async ({ visualiser, page }) => {
      await visualiser.open(op.topic, op.data);
      await visualiser.runToEnd(op.command, ...op.args);
      const tree = await visualiser.tree();
      const link = await visualiser.copyLink();
      expect(new URL(link).origin, `${op.name}, then Copy link: the link should be on this site`).toBe(new URL(page.url()).origin);
      expect(new URL(link).pathname, `${op.name}, then Copy link: the link's path`).toBe(copied[op.topic]);

      await page.goto(link);
      await expect.poll(() => visualiser.values(), { message: `${op.name}, link copied and opened (${link}): the values drawn` }).toEqual(op.after);
      expect(await visualiser.tree(), `${op.name}, link copied and opened: the drawing should have the same shape as before`).toBe(tree);
    });
  }

  /** Runs 7 into the page at 5× and checks it is drawn: the page still works. */
  const expectUsable = async (visualiser: DetailedVisualiserPage, topic: TopicSlug, link: string) => {
    const seven = ADD_SEVEN[topic];
    const usable = `${link}, then ${seven.command}(${seven.args.join(', ')}) at 5×`;
    await visualiser.transport.setSpeed(5);
    await visualiser.run(seven.command, ...seven.args);
    expect(await visualiser.operationError(seven.command), `${usable}: should run without an error message`).toBe('');
    await expect.poll(() => visualiser.values(), { timeout: 30_000, message: `${usable}: the page should work, and 7 should be drawn` }).toContain(7);
  };

  for (const op of SHELL_RUNS) {
    for (const { what, segment, drawn } of oddLinks) {
      test(`${op.topic}: a link with ${what} opens a usable page`, async ({ visualiser }) => {
        const link = `/visualiser/${op.topic}/${segment}`;
        await visualiser.open(op.topic, segment);
        expect(await visualiser.values(), `${link}: the values drawn, left to right (in order for a tree)`).toEqual(drawn);
        await expectUsable(visualiser, op.topic, link);
      });
    }

    test(`${op.topic}: a link with only letters opens a usable page with random data, as with no data`, async ({ visualiser }) => {
      const link = `/visualiser/${op.topic}/abcd`;
      await visualiser.open(op.topic, 'abcd');
      const values = await visualiser.values();
      expect(values.length, `${link}: random data should be drawn, 5 to 12 values (drew [${values.join(', ')}])`).toBeGreaterThanOrEqual(5);
      expect(values.length, `${link}: random data should be drawn, 5 to 12 values (drew [${values.join(', ')}])`).toBeLessThanOrEqual(12);
      await expectUsable(visualiser, op.topic, link);
    });
  }
});
