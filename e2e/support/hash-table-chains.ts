/**
 * A hash table that uses separate chaining, as the tests write one: `{ 1: [12, 23] }` is 12 -> 23 in bucket 1 and nothing
 * in the other ten.
 */

export type FilledChains = Readonly<Record<number, readonly number[]>>;

/** All 11 buckets' keys, in chain order. */
const everyBucket = (filled: FilledChains): (readonly number[])[] => Array.from({ length: 11 }, (_, bucket) => filled[bucket] ?? []);

/** A share-link segment that opens the table: `c`, then the 11 buckets joined by `-`, each its keys as two digits in chain order. */
export const chainLink = (filled: FilledChains): string =>
  `c${everyBucket(filled)
    .map((keys) => keys.map((key) => String(key).padStart(2, '0')).join(''))
    .join('-')}`;

/** The keys bucket by bucket, each chain from its first node. */
export const keysOfChains = (filled: FilledChains): number[] => everyBucket(filled).flat();

/** A table's buckets that aren't empty: `1: 12 -> 23, 5: 16`, or `no keys`. */
export const describeFilledChains = (filled: FilledChains): string =>
  everyBucket(filled)
    .flatMap((keys, bucket) => (keys.length ? [`${bucket}: ${keys.join(' -> ')}`] : []))
    .join(', ') || 'no keys';
