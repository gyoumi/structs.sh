import { describe, expect, test } from 'vitest';
import type { HashSlot } from '@/Services/challenges/challenges';
import { findTopic, parseSharedInitial, shareLink } from './topics';

/**
 * The hash-tables share codec with chaining (docs/hash-table-v2.md, step 1c, "State and share
 * links"): a chained table's state `{ strategy: 'chaining', chains }` links as `c`, then the 11
 * buckets joined by `-`, and a `c` link opens as that state. Linear links are unchanged (their
 * tests are in topics.hashTable.test.ts).
 */

const ORIGIN = 'https://structs.sh';
const show = (value: unknown) => JSON.stringify(value);

const chains = (filled: Record<number, number[]> = {}): number[][] =>
  Array.from({ length: 11 }, (_, b) => [...(filled[b] ?? [])]);

const chained = (c: number[][]) => ({ strategy: 'chaining' as const, chains: c });

const THREE = chains({ 1: [12, 23, 34], 2: [2], 4: [4, 15, 26] });
const THREE_SEGMENT = 'c-122334-02--041526------';

describe('the hash-tables codec with a chained table', () => {
  test('encode writes a chained state as its c segment', () => {
    const codec = findTopic('hash-tables')?.share;
    expect(codec?.encode(chained(THREE)), `hash-tables share.encode(${show(chained(THREE))})`).toBe(
      THREE_SEGMENT
    );
    expect(codec?.encode(chained(chains())), 'hash-tables share.encode(chaining, no keys)').toBe(
      'c----------'
    );
  });

  test('decode reads a c segment as { state: { strategy: "chaining", chains } }', () => {
    const codec = findTopic('hash-tables')?.share;
    expect(codec?.decode(THREE_SEGMENT), `hash-tables share.decode('${THREE_SEGMENT}')`).toEqual({
      state: chained(THREE),
    });
  });

  test('shareLink writes /visualiser/hash-tables/c…', () => {
    expect(
      shareLink('hash-tables', chained(THREE), ORIGIN),
      `shareLink('hash-tables', ${show(chained(THREE))})`
    ).toBe(`${ORIGIN}/visualiser/hash-tables/${THREE_SEGMENT}`);
    expect(
      shareLink('hash-tables', chained(chains({ 1: [12, 23] })), ORIGIN),
      "shareLink('hash-tables', chaining {1: [12, 23]})"
    ).toBe(`${ORIGIN}/visualiser/hash-tables/c-1223---------`);
  });

  test('parseSharedInitial opens a c link as the chained state', () => {
    expect(
      parseSharedInitial('hash-tables', 'c-1223---------'),
      "parseSharedInitial('hash-tables', 'c-1223---------')"
    ).toEqual({
      state: chained(chains({ 1: [12, 23] })),
    });
    expect(
      parseSharedInitial('hash-tables', 'c----------'),
      "parseSharedInitial('hash-tables', 'c----------'): an empty chained table"
    ).toEqual({
      state: chained(chains()),
    });
  });

  test('a link made by shareLink opens to the same chains', () => {
    const c = chains({ 0: [0, 11, 22], 3: [3], 10: [21, 10] });
    const segment = shareLink('hash-tables', chained(c), ORIGIN).split('/').pop();
    expect(
      parseSharedInitial('hash-tables', segment),
      `round trip of ${show(c)} through shareLink then parseSharedInitial (segment '${segment}')`
    ).toEqual({
      state: chained(c),
    });
  });

  test.each([
    { segment: 'c-1223--------', why: '10 buckets' },
    { segment: 'c12----------', why: '12 in bucket 0' },
    { segment: 'c-1212---------', why: '12 twice' },
    { segment: 'c-1x---------', why: 'a chunk that is not two digits' },
  ])("parseSharedInitial ignores the malformed '$segment' ($why)", ({ segment, why }) => {
    expect(
      parseSharedInitial('hash-tables', segment),
      `parseSharedInitial('hash-tables', '${segment}'): ${why}`
    ).toBeUndefined();
  });

  test('a linear table still links and opens as slots', () => {
    const E: HashSlot = { kind: 'empty' };
    const slots: HashSlot[] = [
      E,
      { kind: 'occupied', key: 12 },
      { kind: 'occupied', key: 23 },
      ...Array.from({ length: 8 }, () => E),
    ];
    expect(
      shareLink('hash-tables', slots, ORIGIN),
      'shareLink of a linear table with 12 and 23 in buckets 1 and 2'
    ).toBe(`${ORIGIN}/visualiser/hash-tables/s--1223----------------`);
    expect(
      parseSharedInitial('hash-tables', 's--1223----------------'),
      "parseSharedInitial('hash-tables', 's--1223----------------')"
    ).toEqual({
      state: slots,
    });
  });
});
