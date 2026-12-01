import { describe, expect, it } from 'vitest';
import { decodeHashTableShare, encodeHashTableChains } from './shareEncoding';

/**
 * Share links for a chained table (docs/hash-table-v2.md, step 1c, "State and share links"): `c`,
 * then the 11 buckets joined by `-`, each bucket its keys as two digits in chain order.
 * decodeHashTableShare reads one back as `{ kind: 'chains', chains }`, and ignores (undefined) a
 * segment with the wrong number of buckets, a chunk that isn't two digits, a key in a bucket other
 * than key % 11, or a key twice. The linear formats are tested in shareEncoding.test.ts.
 */

const show = (value: unknown) => JSON.stringify(value);

/** 11 chains, empty except for `filled`. */
const chains = (filled: Record<number, number[]> = {}): number[][] =>
  Array.from({ length: 11 }, (_, b) => [...(filled[b] ?? [])]);

const CASES = [
  { label: '12 and 23 in bucket 1', c: chains({ 1: [12, 23] }), segment: 'c-1223---------' },
  { label: 'no keys', c: chains(), segment: 'c----------' },
  {
    label: 'keys below 10, padded to two digits',
    c: chains({ 0: [0, 11], 1: [1], 9: [9] }),
    segment: 'c0011-01--------09-',
  },
  { label: 'a key in the last bucket', c: chains({ 10: [10, 21] }), segment: 'c----------1021' },
  {
    label: 'the longest chain, 0 → 11 → … → 99 in bucket 0',
    c: chains({ 0: [0, 11, 22, 33, 44, 55, 66, 77, 88, 99] }),
    segment: 'c00112233445566778899----------',
  },
  {
    label: 'three chains, kept in chain order (not sorted)',
    c: chains({ 1: [34, 12, 23], 2: [2], 4: [4, 15, 26] }),
    segment: 'c-341223-02--041526------',
  },
];

describe('encodeHashTableChains', () => {
  it.each(CASES)('writes $label as $segment', ({ c, segment }) => {
    const encoded =
      typeof encodeHashTableChains === 'function'
        ? encodeHashTableChains(c)
        : '<encodeHashTableChains is not exported>';
    expect(
      encoded,
      `encodeHashTableChains(${show(c)}): 'c', then each bucket's keys as two digits, buckets joined by '-'`
    ).toBe(segment);
  });
});

describe('decodeHashTableShare reads a c segment', () => {
  it.each(CASES)('reads $segment back as $label', ({ c, segment }) => {
    expect(decodeHashTableShare(segment), `decodeHashTableShare('${segment}')`).toEqual({
      kind: 'chains',
      chains: c,
    });
  });

  it.each(CASES)('round trips $label through encode then decode', ({ c }) => {
    const encoded =
      typeof encodeHashTableChains === 'function'
        ? encodeHashTableChains(c)
        : '<encodeHashTableChains is not exported>';
    expect(
      decodeHashTableShare(encoded),
      `decodeHashTableShare(encodeHashTableChains(${show(c)}) = '${encoded}')`
    ).toEqual({
      kind: 'chains',
      chains: c,
    });
  });

  const MALFORMED = [
    { segment: 'c', why: 'one bucket, not 11' },
    { segment: 'c---------', why: '10 buckets' },
    { segment: 'c-----------', why: '12 buckets' },
    { segment: 'c-1223--------', why: '10 buckets, one of them holding keys' },
    { segment: 'c-122---------', why: 'a one-digit chunk after 12' },
    { segment: 'c-123---------', why: 'three digits in bucket 1' },
    { segment: 'c-1a---------', why: 'a chunk that is not two digits' },
    { segment: 'c-12 23---------', why: 'a space between keys' },
    { segment: 'c-100---------', why: 'a key above 99 (three digits)' },
    { segment: 'c12----------', why: '12 in bucket 0, but 12 % 11 = 1' },
    { segment: 'c-1213---------', why: '13 in bucket 1, but 13 % 11 = 2' },
    { segment: 'c----------11', why: '11 in bucket 10, but 11 % 11 = 0' },
    { segment: 'c-1212---------', why: '12 twice in bucket 1' },
    { segment: 'c-122312---------', why: '12 twice in bucket 1, apart' },
  ];
  it.each(MALFORMED)("ignores '$segment' ($why)", ({ segment, why }) => {
    expect(
      decodeHashTableShare(segment),
      `decodeHashTableShare('${segment}'): ${why}, so the link is ignored`
    ).toBeUndefined();
  });
});

describe('decodeHashTableShare still reads the linear formats', () => {
  it.each([
    {
      segment: 'empty',
      want: { kind: 'slots', slots: Array.from({ length: 11 }, () => ({ kind: 'empty' })) },
    },
    { segment: '122334', want: { kind: 'keys', keys: [12, 23, 34] } },
    {
      segment: 's--1223xx------------10',
      want: {
        kind: 'slots',
        slots: [
          { kind: 'empty' },
          { kind: 'occupied', key: 12 },
          { kind: 'occupied', key: 23 },
          { kind: 'tombstone' },
          ...Array.from({ length: 6 }, () => ({ kind: 'empty' })),
          { kind: 'occupied', key: 10 },
        ],
      },
    },
  ])("reads '$segment' as before", ({ segment, want }) => {
    expect(
      decodeHashTableShare(segment),
      `decodeHashTableShare('${segment}'), unchanged by chaining`
    ).toEqual(want);
  });
});
