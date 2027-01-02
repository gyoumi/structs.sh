import { describe, expect, test } from 'vitest';
import { chained, chains } from '@/test/chainedTables';
import { K, table } from '@/test/hashTables';
import { findTopic, parseSharedInitial, shareLink } from './topics';

/**
 * The hash-tables share codec with separate chaining ("State and links" of 11b, section 28 of docs/structs-compiler.md): a
 * chained table links as `c` and its 11 buckets, and a `c` link opens the same chains. One with another number of buckets, a
 * key twice, or a key outside its own bucket is ignored. The probing strategies' links are in
 * topics.hashTable.test.ts and topics.hashTableProbing.test.ts.
 */

const PAGE = 'https://structs.sh/visualiser/hash-tables/';
const linkOf = (state: unknown) => shareLink('hash-tables', state, 'https://structs.sh');

const LINKED = [
  { label: 'no keys', c: chains(), segment: 'c----------' },
  { label: 'one chain', c: chains({ 1: [12, 23] }), segment: 'c-1223---------' },
  {
    label: 'three chains',
    c: chains({ 1: [12, 23, 34], 2: [2], 4: [4, 15, 26] }),
    segment: 'c-122334-02--041526------',
  },
  {
    label: 'chains in the first and last buckets, not in key order',
    c: chains({ 0: [22, 0, 11], 10: [21, 10] }),
    segment: 'c220011----------2110',
  },
];

describe('the hash-tables codec with a chained table', () => {
  test.each(LINKED)('$label: links as $segment, which opens it again', ({ c, segment }) => {
    expect(linkOf(chained(c)), `shareLink of ${JSON.stringify(chained(c))}`).toBe(
      `${PAGE}${segment}`
    );
    expect(
      parseSharedInitial('hash-tables', segment),
      `parseSharedInitial('hash-tables', '${segment}')`
    ).toEqual({ state: chained(c) });
  });

  test('a capital C opens the same table', () => {
    expect(
      parseSharedInitial('hash-tables', 'C-1223---------'),
      "parseSharedInitial('hash-tables', 'C-1223---------')"
    ).toEqual({ state: chained(chains({ 1: [12, 23] })) });
  });

  test.each([
    { segment: 'c', why: 'one bucket' },
    { segment: 'c---------', why: '10 buckets' },
    { segment: 'c-----------', why: '12 buckets' },
    { segment: 'c-1223--------', why: '10 buckets, one of them with keys' },
    { segment: 'c-1223----------', why: '12 buckets, one of them with keys' },
    { segment: 'c-122---------', why: 'a digit left over after 12' },
    { segment: 'c-1---------', why: 'a key of one digit' },
    { segment: 'c-1a---------', why: 'a key that is not two digits' },
    { segment: 'c-xx---------', why: 'a tombstone, which chains have none of' },
    { segment: 'c-12 23---------', why: 'a space between keys' },
    { segment: 'c-100---------', why: 'a key of three digits' },
    { segment: 'c12----------', why: '12 in bucket 0, and 12 % 11 is 1' },
    { segment: 'c-1213---------', why: '13 in bucket 1, and 13 % 11 is 2' },
    { segment: 'c----------11', why: '11 in bucket 10, and 11 % 11 is 0' },
    { segment: 'c-1212---------', why: '12 twice in a row' },
    { segment: 'c-122312---------', why: '12 twice, with 23 between' },
  ])("ignores '$segment' ($why)", ({ segment, why }) => {
    expect(
      parseSharedInitial('hash-tables', segment),
      `parseSharedInitial('hash-tables', '${segment}'): ${why}, so the page starts with random keys`
    ).toBeUndefined();
  });

  test.each([
    { what: 'a key above 99', state: chained(chains({ 1: [100] })) },
    { what: '10 chains', state: { strategy: 'chaining', chains: chains().slice(1) } },
    { what: 'no chains', state: { strategy: 'chaining' } },
    { what: 'chains with an unknown strategy', state: { strategy: 'cuckoo', chains: chains() } },
  ])('writes nothing for a state with $what', ({ state }) => {
    expect(
      findTopic('hash-tables')?.share?.encode(state),
      `hash-tables share.encode(${JSON.stringify(state)})`
    ).toBeUndefined();
  });

  test('the other strategies still link and open as they did', () => {
    const slots = table({ 1: K(12), 2: K(23) });
    const buckets = '--1223----------------';
    expect(linkOf(slots), 'shareLink of a linear table with 12 and 23 in buckets 1 and 2').toBe(
      `${PAGE}s${buckets}`
    );
    expect(
      [`s${buckets}`, `q${buckets}`, 'empty', '1223'].map((segment) =>
        parseSharedInitial('hash-tables', segment)
      ),
      `parseSharedInitial of 's${buckets}', the same with q, 'empty' and '1223'`
    ).toEqual([
      { state: slots },
      { state: { strategy: 'quadratic', slots } },
      { state: table() },
      [12, 23],
    ]);
  });
});
