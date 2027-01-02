import { describe, expect, test } from 'vitest';
import { K, pictureOf, T, table } from '@/test/hashTables';
import type { HashSlot } from '@/visualiser-src/hash-table-visualiser/c/hashTableStep';
import type { ProbingTableState } from '@/visualiser-src/hash-table-visualiser/util/probingState';
import { findTopic, parseSharedInitial, shareLink } from './topics';

/**
 * The hash-tables share codec with quadratic probing and double hashing (section 28 of docs/structs-compiler.md): a state `{ strategy: 'quadratic' | 'double', slots }` links as `q…` or `d…` (v1's 22
 * characters after the prefix), and a valid `q`/`Q`/`d`/`D` link opens as that state. A link whose
 * keys that strategy couldn't have put there is ignored. Linear probing's links are in
 * topics.hashTable.test.ts.
 */

const ORIGIN = 'https://structs.sh';

const probing = (
  strategy: ProbingTableState['strategy'],
  slots: HashSlot[]
): ProbingTableState => ({ strategy, slots });

const describeState = (state: ProbingTableState) => `${state.strategy} ${pictureOf(state.slots)}`;

/** 0, 11, 22, 33, 44 all hash to 0; quadratic probing puts them in 0, 1, 4, 9 and 5. */
const QUADRATIC = probing('quadratic', table({ 0: K(0), 1: K(11), 4: K(22), 5: K(44), 9: K(33) }));
const QUADRATIC_SEGMENT = 'q0011----2244------33--';
/** 0 in 0, DEL in 1, 22 in 4 (quadratic: 0, 1, 4). */
const QUADRATIC_DEL = probing('quadratic', table({ 0: K(0), 1: T, 4: K(22) }));
const QUADRATIC_DEL_SEGMENT = 'q00xx----22------------';
/** 12 in 1, 6 in 6, then 23 (h1 = 1, h2 = 5) probed 1, 6, 0. */
const DOUBLE = probing('double', table({ 0: K(23), 1: K(12), 6: K(6) }));
const DOUBLE_SEGMENT = 'd2312--------06--------';
/** 0 in 0, DEL in 3, 11 in 6 (h1 = 0, h2 = 7 - 11 % 7 = 3: 0, 3, 6). */
const DOUBLE_DEL = probing('double', table({ 0: K(0), 3: T, 6: K(11) }));
const DOUBLE_DEL_SEGMENT = 'd00----xx----11--------';
const EMPTY_TAIL = '-'.repeat(22);

const LINKED: { label: string; state: ProbingTableState; segment: string }[] = [
  { label: 'quadratic 0, 11, 22, 33, 44', state: QUADRATIC, segment: QUADRATIC_SEGMENT },
  { label: 'quadratic with a DEL', state: QUADRATIC_DEL, segment: QUADRATIC_DEL_SEGMENT },
  { label: 'empty quadratic', state: probing('quadratic', table()), segment: `q${EMPTY_TAIL}` },
  { label: 'double 12, 6, 23', state: DOUBLE, segment: DOUBLE_SEGMENT },
  { label: 'double with a DEL', state: DOUBLE_DEL, segment: DOUBLE_DEL_SEGMENT },
  { label: 'empty double', state: probing('double', table()), segment: `d${EMPTY_TAIL}` },
];

describe('the hash-tables codec with quadratic and double hashing tables', () => {
  test.each(LINKED)('shareLink writes $label as $segment', ({ state, segment }) => {
    expect(
      shareLink('hash-tables', state, ORIGIN),
      `shareLink('hash-tables', { strategy: '${state.strategy}', slots: ${pictureOf(state.slots)} })`
    ).toBe(`${ORIGIN}/visualiser/hash-tables/${segment}`);
    expect(
      findTopic('hash-tables')?.share?.encode(state),
      `hash-tables share.encode(${describeState(state)})`
    ).toBe(segment);
  });

  test.each(LINKED)('parseSharedInitial opens $segment as $label', ({ state, segment }) => {
    expect(
      parseSharedInitial('hash-tables', segment),
      `parseSharedInitial('hash-tables', '${segment}') should be { state: { strategy: '${state.strategy}', slots: ${pictureOf(state.slots)} } }`
    ).toEqual({ state });
  });

  test('uppercase Q and D links open the same tables', () => {
    const cases: [string, ProbingTableState][] = [
      [`Q${QUADRATIC_SEGMENT.slice(1)}`, QUADRATIC],
      [`D${DOUBLE_DEL_SEGMENT.slice(1)}`, DOUBLE_DEL],
    ];
    cases.forEach(([segment, state]) =>
      expect(
        parseSharedInitial('hash-tables', segment),
        `parseSharedInitial('hash-tables', '${segment}') should be { state: ${describeState(state)} }`
      ).toEqual({ state })
    );
  });

  test('a link made by shareLink opens to the same strategy and buckets', () => {
    [QUADRATIC, QUADRATIC_DEL, DOUBLE, DOUBLE_DEL].forEach((state) => {
      const segment = shareLink('hash-tables', state, ORIGIN).split('/').pop();
      expect(
        parseSharedInitial('hash-tables', segment),
        `round trip of ${describeState(state)} through shareLink then parseSharedInitial (segment '${segment}')`
      ).toEqual({ state });
    });
  });

  test.each([
    {
      segment: 'q001122----------------',
      why: '0, 11, 22 packed in 0, 1, 2: quadratic probing from 0 never reaches bucket 2',
    },
    {
      segment: 'q0011--22--------------',
      why: '22 in 3: quadratic probing from 0 reaches 3 only after passing the empty bucket 4',
    },
    {
      segment: 'q--1212----------------',
      why: '12 twice',
    },
    {
      segment: 'd--1223----------------',
      why: '23 in 2: double hashing from 1 in steps of 5 passes the empty bucket 6 first',
    },
    {
      segment: 'd----------------------23',
      why: '12 buckets',
    },
    {
      segment: 'q--12',
      why: '2 buckets',
    },
    {
      segment: 'dzz--------------------',
      why: "'zz' is not a bucket",
    },
  ])("parseSharedInitial ignores '$segment' ($why)", ({ segment, why }) => {
    expect(
      parseSharedInitial('hash-tables', segment),
      `parseSharedInitial('hash-tables', '${segment}') should be undefined: ${why}`
    ).toBeUndefined();
  });

  test('the same buckets that are invalid as q or d open fine as a linear s link', () => {
    const cases: [string, HashSlot[]][] = [
      ['s001122----------------', table({ 0: K(0), 1: K(11), 2: K(22) })],
      ['s--1223----------------', table({ 1: K(12), 2: K(23) })],
    ];
    cases.forEach(([segment, slots]) =>
      expect(
        parseSharedInitial('hash-tables', segment),
        `parseSharedInitial('hash-tables', '${segment}') (linear probing) should be { state: ${pictureOf(slots)} }`
      ).toEqual({ state: slots })
    );
  });

  test.each([
    { what: 'a missing key', state: [{ kind: 'occupied' }, ...table().slice(1)] },
    {
      what: 'a string key',
      state: { strategy: 'double', slots: [{ kind: 'occupied', key: '1' }, ...table().slice(1)] },
    },
    { what: 'a fractional key', state: probing('quadratic', table({ 0: K(0.5) })) },
    { what: 'a negative key', state: table({ 0: K(-1) }) },
    { what: 'a key above 99', state: table({ 1: K(100) }) },
    { what: 'ten buckets', state: { strategy: 'quadratic', slots: table().slice(1) } },
    { what: 'an unknown strategy', state: { strategy: 'cuckoo', slots: table() } },
    { what: 'no buckets', state: { strategy: 'double' } },
  ])('share.encode writes nothing for a state with $what', ({ state }) => {
    expect(
      findTopic('hash-tables')?.share?.encode(state),
      `hash-tables share.encode(${JSON.stringify(state)})`
    ).toBeUndefined();
  });
});
