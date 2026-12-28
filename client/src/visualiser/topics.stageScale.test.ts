import { describe, expect, test } from 'vitest';
import { MIN_READABLE_SCALE } from './stageBounds';
import { findTopic, type TopicSlug } from './topics';

/**
 * Only the linked list and the hash table have a smallest drawing size ("A smallest size for lists and hash tables" in
 * 11b, section 28 of docs/structs-compiler.md). Their topics say so with `minScale`; without it a drawing shrinks to fit,
 * however small that is.
 */

const minScaleOf = (slug: TopicSlug) => {
  const topic = findTopic(slug);
  expect(topic, `findTopic('${slug}') should return the topic`).toBeDefined();
  return topic?.minScale;
};

describe('topic minScale', () => {
  test.each<TopicSlug>(['linked-lists', 'hash-tables'])(
    "'%s' is never drawn smaller than MIN_READABLE_SCALE, and pans",
    (slug) => {
      expect(
        minScaleOf(slug),
        `findTopic('${slug}').minScale should be MIN_READABLE_SCALE (${MIN_READABLE_SCALE}), so its stage pans instead of shrinking below it`
      ).toBe(MIN_READABLE_SCALE);
    }
  );

  test.each<TopicSlug>([
    'sorting-algorithms',
    'binary-search-trees',
    'avl-trees',
    'heaps',
    'graphs',
  ])("'%s' has no minScale, and shrinks to fit", (slug) => {
    expect(
      minScaleOf(slug),
      `findTopic('${slug}').minScale should be undefined, so its drawing still shrinks to fit the stage`
    ).toBeUndefined();
  });
});
