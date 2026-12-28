import { describe, expect, it } from 'vitest';
import { hashTableAnswer } from '@/test/hashTableModel';
import { E, K, pictureOf, STRATEGIES, T, table as tableOf } from '@/test/hashTables';
import { createRng } from '@/test/sortingParity';
import type { HashSlot, ProbingStrategy } from '../c/hashTableStep';
import {
  decodeHashTableShare,
  encodeHashTableSlots,
  isValidProbingSlots,
  type ParsedHashTableShare,
} from './shareEncoding';

/**
 * Share links for quadratic probing (`q…`) and double hashing (`d…`) (section 28 of docs/structs-compiler.md): the prefix, then v1's 22 characters (`--` empty, `xx` DEL, two digits per key). An
 * empty table is `q----------------------` or `d----------------------`, never `empty`, which stays
 * linear. `isValidProbingSlots` checks each key can be reached along its strategy's 11 probes from
 * `key mod 11` (double hashing steps by `7 - key mod 7`) without passing an empty bucket.
 */

const show = (value: unknown) => JSON.stringify(value);

/** 11 buckets, each `fill` except `filled` (bucket → slot). */
const table = (filled: Record<number, HashSlot> = {}, fill: HashSlot = E): HashSlot[] =>
  tableOf(filled).map((slot, i) => (i in filled ? slot : fill));

/** 0, 11, 22, 33, 44 all hash to 0; quadratic probing puts them in 0, 1, 4, 9 and 5. */
const QUADRATIC_CHAIN = table({ 0: K(0), 1: K(11), 4: K(22), 5: K(44), 9: K(33) });
const QUADRATIC_CHAIN_SEGMENT = 'q0011----2244------33--';
/** 12 in 1, 6 in 6, then 23 (h1 = 1, h2 = 7 - 23 % 7 = 5) probed 1, 6, 0. */
const DOUBLE_HOP = table({ 0: K(23), 1: K(12), 6: K(6) });
const DOUBLE_HOP_SEGMENT = 'd2312--------06--------';
/** 0 in 0, 22 behind a DEL in 1 (quadratic: 0, 1, 4), and 7 padded to two digits. */
const WITH_TOMBSTONE = table({ 0: K(0), 1: T, 4: K(22), 7: K(7) });

const EMPTY_TAIL = '-'.repeat(22);

describe('encodeHashTableSlots with a probing strategy', () => {
  it.each([
    { strategy: 'quadratic', slots: QUADRATIC_CHAIN, want: QUADRATIC_CHAIN_SEGMENT },
    { strategy: 'double', slots: DOUBLE_HOP, want: DOUBLE_HOP_SEGMENT },
    { strategy: 'quadratic', slots: WITH_TOMBSTONE, want: 'q00xx----22----07------' },
    { strategy: 'double', slots: WITH_TOMBSTONE, want: 'd00xx----22----07------' },
    { strategy: 'quadratic', slots: table(), want: `q${EMPTY_TAIL}` },
    { strategy: 'double', slots: table(), want: `d${EMPTY_TAIL}` },
    { strategy: 'quadratic', slots: table({}, T), want: `q${'xx'.repeat(11)}` },
    { strategy: 'double', slots: table({}, T), want: `d${'xx'.repeat(11)}` },
  ] as const)("'$strategy' writes $want", ({ strategy, slots, want }) => {
    const actual = encodeHashTableSlots(slots, strategy);
    expect(
      actual,
      `encodeHashTableSlots(${pictureOf(slots)}, '${strategy}') should be '${want}' (prefix ${want[0]}, then -- empty, xx DEL or two digits per bucket), got ${show(actual)}`
    ).toBe(want);
    expect(actual.length, `encodeHashTableSlots(..., '${strategy}') is always 23 characters`).toBe(
      23
    );
  });

  it("'linear' and no strategy keep v1's 'empty' and 's…'", () => {
    const tombstoned = table({ 1: K(12), 2: T, 3: K(34) });
    const cases: [string, string, string][] = [
      [
        "encodeHashTableSlots(11 empty, 'linear')",
        encodeHashTableSlots(table(), 'linear'),
        'empty',
      ],
      ['encodeHashTableSlots(11 empty)', encodeHashTableSlots(table()), 'empty'],
      [
        `encodeHashTableSlots(${pictureOf(tombstoned)}, 'linear')`,
        encodeHashTableSlots(tombstoned, 'linear'),
        's--12xx34--------------',
      ],
      [
        `encodeHashTableSlots(${pictureOf(tombstoned)})`,
        encodeHashTableSlots(tombstoned),
        's--12xx34--------------',
      ],
    ];
    cases.forEach(([call, actual, want]) =>
      expect(actual, `${call} should be '${want}'`).toBe(want)
    );
  });

  it.each(['quadratic', 'double'] as const)(
    "'%s' rejects the wrong number of slots and keys outside 0 to 99",
    (strategy) => {
      expect(
        () => encodeHashTableSlots(table().slice(0, 10), strategy),
        `encodeHashTableSlots(10 slots, '${strategy}') should throw naming the 11 slots it needs`
      ).toThrow(/11/);
      [100, -1].forEach((key) =>
        expect(
          () => encodeHashTableSlots(table({ 3: K(key) }), strategy),
          `encodeHashTableSlots(key ${key} in bucket 3, '${strategy}') should throw naming the key`
        ).toThrow(new RegExp(String(key)))
      );
    }
  );
});

describe('decodeHashTableShare with q and d links', () => {
  it.each([
    { segment: QUADRATIC_CHAIN_SEGMENT, strategy: 'quadratic', slots: QUADRATIC_CHAIN },
    {
      segment: `Q${QUADRATIC_CHAIN_SEGMENT.slice(1)}`,
      strategy: 'quadratic',
      slots: QUADRATIC_CHAIN,
    },
    { segment: DOUBLE_HOP_SEGMENT, strategy: 'double', slots: DOUBLE_HOP },
    { segment: `D${DOUBLE_HOP_SEGMENT.slice(1)}`, strategy: 'double', slots: DOUBLE_HOP },
    { segment: 'q00XX----22----07------', strategy: 'quadratic', slots: WITH_TOMBSTONE },
    { segment: 'd00xx----22----07------', strategy: 'double', slots: WITH_TOMBSTONE },
    { segment: `q${EMPTY_TAIL}`, strategy: 'quadratic', slots: table() },
    { segment: `d${EMPTY_TAIL}`, strategy: 'double', slots: table() },
  ] as const)("reads '$segment' as $strategy probing", ({ segment, strategy, slots }) => {
    const actual = decodeHashTableShare(segment);
    expect(
      actual,
      `decodeHashTableShare('${segment}') should be { kind: 'probing', strategy: '${strategy}', slots: ${pictureOf(slots)} }, got ${show(actual)}`
    ).toEqual({ kind: 'probing', strategy, slots });
  });

  it.each([
    { label: 'q with 10 buckets', segment: `q${'-'.repeat(20)}` },
    { label: 'd with 12 buckets', segment: `d${'-'.repeat(24)}` },
    { label: 'q with an odd tail', segment: `q${'-'.repeat(21)}` },
    { label: 'bare q', segment: 'q' },
    { label: 'bare D', segment: 'D' },
    { label: 'd with a letter token', segment: `dab${'-'.repeat(20)}` },
    { label: "q with a half-empty token '-1'", segment: `q-1${'-'.repeat(20)}` },
    { label: 'd with a negative key', segment: `d-5${'-'.repeat(20)}` },
  ])('returns undefined for $label ($segment)', ({ segment }) => {
    let actual: ParsedHashTableShare | undefined;
    expect(() => {
      actual = decodeHashTableShare(segment);
    }, `decodeHashTableShare('${segment}') should not throw`).not.toThrow();
    expect(
      actual,
      `decodeHashTableShare('${segment}') should be undefined, got ${show(actual)}`
    ).toBe(undefined);
  });

  it('round-trips quadratic and double tables through encode then decode', () => {
    const cases: [ProbingStrategy, HashSlot[]][] = [
      ['quadratic', QUADRATIC_CHAIN],
      ['quadratic', WITH_TOMBSTONE],
      ['quadratic', table()],
      ['double', DOUBLE_HOP],
      ['double', table({}, T)],
      ['double', table()],
    ];
    cases.forEach(([strategy, slots]) => {
      const segment = encodeHashTableSlots(slots, strategy);
      expect(
        decodeHashTableShare(segment),
        `decodeHashTableShare(encodeHashTableSlots(${pictureOf(slots)}, '${strategy}') = '${segment}')`
      ).toEqual({ kind: 'probing', strategy, slots });
    });
  });

  it("keeps reading 'empty', 's' and key lists as before", () => {
    const cases: [string, ParsedHashTableShare][] = [
      ['empty', { kind: 'slots', slots: table() }],
      ['s--12xx34--------------', { kind: 'slots', slots: table({ 1: K(12), 2: T, 3: K(34) }) }],
      ['S--12XX34--------------', { kind: 'slots', slots: table({ 1: K(12), 2: T, 3: K(34) }) }],
      ['122334', { kind: 'keys', keys: [12, 23, 34] }],
    ];
    cases.forEach(([segment, want]) =>
      expect(
        decodeHashTableShare(segment),
        `decodeHashTableShare('${segment}') (pre-v2 link)`
      ).toEqual(want)
    );
  });
});

type ValidityCase = {
  label: string;
  slots: HashSlot[];
  want: Record<ProbingStrategy, boolean>;
};

const VALIDITY: ValidityCase[] = [
  {
    label: 'an empty table',
    slots: table(),
    want: { linear: true, quadratic: true, double: true },
  },
  {
    label: 'every bucket DEL',
    slots: table({}, T),
    want: { linear: true, quadratic: true, double: true },
  },
  {
    label: 'each key in its home bucket (12 in 1, 6 in 6)',
    slots: table({ 1: K(12), 6: K(6) }),
    want: { linear: true, quadratic: true, double: true },
  },
  {
    label: '0, 11, 22, 33, 44 where quadratic puts them (0, 1, 4, 9, 5)',
    slots: QUADRATIC_CHAIN,
    want: { linear: false, quadratic: true, double: false },
  },
  {
    label: '0, 11, 22 packed in 0, 1, 2 (linear)',
    slots: table({ 0: K(0), 1: K(11), 2: K(22) }),
    want: { linear: true, quadratic: false, double: false },
  },
  {
    label: '23 in 0 after 12 in 1 and 6 in 6 (double: 1, 6, 0)',
    slots: DOUBLE_HOP,
    want: { linear: false, quadratic: false, double: true },
  },
  {
    label: '22 in 4 behind a DEL in 1 (quadratic: 0, 1, 4), 7 home',
    slots: WITH_TOMBSTONE,
    want: { linear: false, quadratic: true, double: false },
  },
  {
    label: 'key 0 in 2 with every other bucket DEL (no empty bucket at all)',
    slots: table({ 2: K(0) }, T),
    want: { linear: true, quadratic: false, double: true },
  },
  {
    label: 'key 3 in bucket 4, a gap: bucket 3 empty',
    slots: table({ 4: K(3) }),
    want: { linear: false, quadratic: false, double: false },
  },
  {
    label: '12 twice (buckets 1 and 2)',
    slots: table({ 1: K(12), 2: K(12) }),
    want: { linear: false, quadratic: false, double: false },
  },
  {
    label: 'every bucket quadratic probing reaches from 0 full, 66 in 2, which it never reaches',
    slots: table({ ...{ 0: K(0), 1: K(11), 3: K(55), 4: K(22), 5: K(44), 9: K(33) }, 2: K(66) }),
    want: { linear: false, quadratic: false, double: false },
  },
];

describe('isValidProbingSlots', () => {
  describe.each(VALIDITY)('$label', ({ label, slots, want }) => {
    it.each(['linear', 'quadratic', 'double'] as const)("with '%s'", (strategy) => {
      expect(
        isValidProbingSlots(slots, strategy),
        `isValidProbingSlots(${pictureOf(slots)}, '${strategy}') (${label}) should be ${want[strategy]}`
      ).toBe(want[strategy]);
    });
  });

  it.each(['linear', 'quadratic', 'double'] as const)(
    "with '%s' rejects 10 or 12 slots",
    (strategy) => {
      [10, 12].forEach((n) => {
        const slots = Array.from({ length: n }, () => E);
        expect(
          isValidProbingSlots(slots, strategy),
          `isValidProbingSlots(${n} empty slots, '${strategy}') should be false (a table has 11)`
        ).toBe(false);
      });
    }
  );

  it.each(STRATEGIES)(
    "with '%s' accepts exactly the tables where a search finds every key in its own bucket",
    (strategy) => {
      // Two keys the same are refused by this too, as a search only gets to one of them.
      const isRight = (slots: HashSlot[]) =>
        slots.every((slot, index) => {
          if (slot.kind !== 'occupied') return true;
          const last = hashTableAnswer(slots, { kind: 'search', key: slot.key }, strategy).steps.at(
            -1
          );
          return last?.kind === 'found' && last.index === index;
        });
      const tables = Array.from({ length: 1500 }, (_, seed) => {
        const next = createRng(1100 + seed);
        const keys = 1 + next(4);
        return table({}, next(3) === 0 ? T : E).map(
          (slot, index): HashSlot =>
            // A key of this bucket, or of one a few before it.
            next(11) < keys ? K(((index + 11 - next(3) * next(5)) % 11) + 11 * next(9)) : slot
        );
      });
      const valid = tables.filter(isRight).length;
      expect(
        valid > 100 && valid < 1400,
        `test setup: ${valid} of ${tables.length} random tables are right for ${strategy}, enough of both kinds`
      ).toBe(true);
      expect(
        tables
          .filter((slots) => isValidProbingSlots(slots, strategy) !== isRight(slots))
          .slice(0, 3)
          .map((slots) => `${pictureOf(slots)} should be ${isRight(slots) ? 'valid' : 'refused'}`),
        `isValidProbingSlots(slots, '${strategy}') on ${tables.length} random tables: the first it is wrong about`
      ).toEqual([]);
    }
  );
});
