import { describe, expect, test } from 'vitest';
import { MIN_READABLE_SCALE } from './stageBounds';
import { findTopic, type Topic, type TopicSlug } from './topics';

/**
 * Only visualisers whose steps report a focus get the smallest scale (docs/hash-table-v2.md, "The
 * stage follows the active row", agreed 2 December 2026). The topic says so with `minScale`, which
 * the visualiser page passes to its stage: MIN_READABLE_SCALE for the linked list and the hash
 * table, left undefined for sorting, BST and AVL so they keep shrinking to fit on a phone.
 */

const minScaleOf = (slug: TopicSlug) => {
  const topic = findTopic(slug);
  expect(topic, `findTopic('${slug}') should return the topic`).toBeDefined();
  return (topic as Topic & { minScale?: number }).minScale;
};

describe('topic minScale', () => {
  test.each<TopicSlug>(['linked-lists', 'hash-tables'])(
    "'%s' reports a focus, so it draws at MIN_READABLE_SCALE and pans",
    (slug) => {
      expect(
        minScaleOf(slug),
        `findTopic('${slug}').minScale should be MIN_READABLE_SCALE (${MIN_READABLE_SCALE}), so its stage pans instead of shrinking below it`
      ).toBe(MIN_READABLE_SCALE);
    }
  );

  test.each<TopicSlug>(['sorting-algorithms', 'binary-search-trees', 'avl-trees'])(
    "'%s' reports no focus, so it has no minScale and shrinks to fit",
    (slug) => {
      expect(
        minScaleOf(slug),
        `findTopic('${slug}').minScale should be undefined: its steps report no focus, so the stage can't follow them and must shrink the drawing to fit instead`
      ).toBeUndefined();
    }
  );
});
