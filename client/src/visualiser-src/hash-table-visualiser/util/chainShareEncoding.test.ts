import { describe, expect, it } from 'vitest';
import { chains } from '@/test/chainedTables';
import { decodeHashTableShare, encodeHashTableChains } from './shareEncoding';

/**
 * Share links for a chained table ("State and links" of 11b, section 28 of docs/structs-compiler.md): `c`, then the 11
 * buckets joined by `-`, each its keys as two digits in chain order. Which links are ignored is in
 * visualiser/topics.hashChaining.test.ts, as the page sees them.
 */

const show = (value: unknown) => JSON.stringify(value);

const CASES = [
  { label: '12 and 23 in bucket 1', c: chains({ 1: [12, 23] }), segment: 'c-1223---------' },
  { label: 'no keys', c: chains(), segment: 'c----------' },
  {
    label: 'keys below 10, padded to two digits',
    c: chains({ 0: [0, 11], 1: [1], 9: [9] }),
    segment: 'c0011-01--------09-',
  },
  { label: 'keys in the last bucket', c: chains({ 10: [10, 21] }), segment: 'c----------1021' },
  {
    label: 'the longest chain, 0 → 11 → … → 99 in bucket 0',
    c: chains({ 0: [0, 11, 22, 33, 44, 55, 66, 77, 88, 99] }),
    segment: 'c00112233445566778899----------',
  },
  {
    label: 'three chains, in chain order and not sorted',
    c: chains({ 1: [34, 12, 23], 2: [2], 4: [4, 15, 26] }),
    segment: 'c-341223-02--041526------',
  },
];

describe('a chained table’s share segment', () => {
  it.each(CASES)('$label: $segment', ({ c, segment }) => {
    expect(encodeHashTableChains(c), `encodeHashTableChains(${show(c)})`).toBe(segment);
    expect(decodeHashTableShare(segment), `decodeHashTableShare('${segment}')`).toEqual({
      kind: 'chains',
      chains: c,
    });
  });
});
