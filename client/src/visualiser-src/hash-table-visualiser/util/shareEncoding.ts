import type { HashSlot, ProbingStrategy } from '../c/hashTableStep';

export const HASH_TABLE_CAPACITY = 11;

/** A shared hash table: every bucket as it stands, or keys to insert in order. */
export type ParsedHashTableShare =
  | { kind: 'slots'; slots: HashSlot[] }
  | { kind: 'probing'; strategy: Exclude<ProbingStrategy, 'linear'>; slots: HashSlot[] }
  | { kind: 'chains'; chains: number[][] }
  | { kind: 'keys'; keys: number[] };

const EMPTY_SEGMENT = 'empty';
const EMPTY_TOKEN = '--';
const TOMBSTONE_TOKEN = 'xx';
const TWO_DIGITS = /^[0-9]{2}$/;
const KEY_LIST = /^(?:[0-9]{2})+$/;
const CHAIN_KEYS = /^(?:[0-9]{2})*$/;
const CHAINS_PREFIX = 'c';
const CHAIN_SEPARATOR = '-';

const SLOTS_PREFIX: Record<ProbingStrategy, string> = { linear: 's', quadratic: 'q', double: 'd' };

/** Whether a hash table takes `key`: a whole number from 0 to 99. */
export const isHashKey = (key: unknown): key is number =>
  typeof key === 'number' && Number.isInteger(key) && key >= 0 && key <= 99;

// Array.every skips holes. A missing bucket or key must invalidate the whole snapshot.
const hasEveryEntry = <T>(value: unknown[], valid: (item: unknown) => item is T): value is T[] => {
  for (let i = 0; i < value.length; i += 1) {
    if (!Object.hasOwn(value, i) || !valid(value[i])) return false;
  }
  return true;
};

export const isBucketList = <T>(
  value: unknown,
  isBucket: (item: unknown) => item is T
): value is T[] =>
  Array.isArray(value) && value.length === HASH_TABLE_CAPACITY && hasEveryEntry(value, isBucket);

export const isHashKeyList = (value: unknown): value is number[] =>
  Array.isArray(value) && hasEveryEntry(value, isHashKey);

const emptySlots = (): HashSlot[] =>
  Array.from({ length: HASH_TABLE_CAPACITY }, () => ({ kind: 'empty' }));

const encodeKey = (key: number): string => {
  if (!isHashKey(key)) {
    throw new Error(`Hash table share encoding needs keys from 0 to 99, got ${String(key)}.`);
  }
  return String(key).padStart(2, '0');
};

const encodeSlot = (slot: HashSlot): string => {
  if (slot.kind === 'empty') return EMPTY_TOKEN;
  if (slot.kind === 'tombstone') return TOMBSTONE_TOKEN;
  return encodeKey(slot.key);
};

/**
 * Encodes all 11 buckets as one URL segment: the strategy's letter (`s`, `q` or `d`) and a two-character
 * token per bucket. An empty linear table is `empty`.
 */
export const encodeHashTableSlots = (
  slots: readonly HashSlot[],
  strategy: ProbingStrategy = 'linear'
): string => {
  if (slots.length !== HASH_TABLE_CAPACITY) {
    throw new Error(
      `Hash table share encoding requires ${HASH_TABLE_CAPACITY} slots, got ${slots.length}.`
    );
  }
  const tokens = slots.map(encodeSlot);
  if (strategy === 'linear' && slots.every((slot) => slot.kind === 'empty')) return EMPTY_SEGMENT;
  return `${SLOTS_PREFIX[strategy]}${tokens.join('')}`;
};

const decodeSlot = (chunk: string): HashSlot | undefined => {
  if (chunk === EMPTY_TOKEN) return { kind: 'empty' };
  if (chunk.toLowerCase() === TOMBSTONE_TOKEN) return { kind: 'tombstone' };
  if (TWO_DIGITS.test(chunk)) return { kind: 'occupied', key: Number(chunk) };
  return undefined;
};

const chunksOf = (text: string): string[] =>
  Array.from({ length: Math.ceil(text.length / 2) }, (_, i) => text.slice(i * 2, i * 2 + 2));

const decodeSlots = (segment: string): HashSlot[] | undefined => {
  if (segment.length !== 1 + HASH_TABLE_CAPACITY * 2) return undefined;
  const slots = chunksOf(segment.slice(1)).map(decodeSlot);
  return slots.every((slot): slot is HashSlot => slot !== undefined) ? slots : undefined;
};

/** Encodes a chained table as `c`, then each bucket's keys as two digits in chain order, buckets joined by `-`. */
export const encodeHashTableChains = (chains: readonly (readonly number[])[]): string => {
  if (chains.length !== HASH_TABLE_CAPACITY) {
    throw new Error(
      `Hash table share encoding requires ${HASH_TABLE_CAPACITY} chains, got ${chains.length}.`
    );
  }
  const buckets = chains.map((chain) => chain.map(encodeKey).join(''));
  return `${CHAINS_PREFIX}${buckets.join(CHAIN_SEPARATOR)}`;
};

/** The chains in a link, or undefined unless there are 11, with each key once and in its own bucket. */
const decodeChains = (segment: string): number[][] | undefined => {
  const buckets = segment.slice(1).split(CHAIN_SEPARATOR);
  if (buckets.length !== HASH_TABLE_CAPACITY) return undefined;
  if (!buckets.every((bucket) => CHAIN_KEYS.test(bucket))) return undefined;
  const chains = buckets.map((bucket) => chunksOf(bucket).map(Number));
  const keys = chains.flat();
  if (new Set(keys).size !== keys.length) return undefined;
  const allAtHome = chains.every((chain, bucket) =>
    chain.every((key) => key % HASH_TABLE_CAPACITY === bucket)
  );
  return allAtHome ? chains : undefined;
};

/** Reads a shared URL segment back, or undefined when it is missing or malformed. */
export const decodeHashTableShare = (
  segment: string | undefined
): ParsedHashTableShare | undefined => {
  if (!segment) return undefined;
  if (segment === EMPTY_SEGMENT) return { kind: 'slots', slots: emptySlots() };
  const slots = decodeSlots(segment);
  switch (segment[0].toLowerCase()) {
    case SLOTS_PREFIX.linear:
      return slots && { kind: 'slots', slots };
    case SLOTS_PREFIX.quadratic:
      return slots && { kind: 'probing', strategy: 'quadratic', slots };
    case SLOTS_PREFIX.double:
      return slots && { kind: 'probing', strategy: 'double', slots };
    case CHAINS_PREFIX: {
      const chains = decodeChains(segment);
      return chains && { kind: 'chains', chains };
    }
    default:
      return KEY_LIST.test(segment)
        ? { kind: 'keys', keys: chunksOf(segment).map(Number) }
        : undefined;
  }
};

/** The bucket that `strategy` tries for `key` after `tried` others. */
const probeIndex = (key: number, tried: number, strategy: ProbingStrategy): number => {
  switch (strategy) {
    case 'linear':
      return (key + tried) % HASH_TABLE_CAPACITY;
    case 'quadratic':
      return (key + tried * tried) % HASH_TABLE_CAPACITY;
    case 'double':
      return (key + tried * (7 - (key % 7))) % HASH_TABLE_CAPACITY;
    default:
      return strategy satisfies never;
  }
};

/** Whether `strategy` finds `key` in bucket `index`, with no empty bucket on the way to stop it. */
const isReachable = (
  slots: readonly HashSlot[],
  key: number,
  index: number,
  strategy: ProbingStrategy
): boolean => {
  const probes = slots.map((_, tried) => probeIndex(key, tried, strategy));
  const reached = probes.indexOf(index);
  return reached >= 0 && probes.slice(0, reached).every((probe) => slots[probe].kind !== 'empty');
};

/** Whether `slots` has distinct keys that `strategy` can each find, so a link to them can be drawn. */
export const isValidProbingSlots = (
  slots: readonly HashSlot[],
  strategy: ProbingStrategy
): boolean => {
  if (slots.length !== HASH_TABLE_CAPACITY) return false;
  const keys = slots.flatMap((slot) => (slot.kind === 'occupied' ? [slot.key] : []));
  if (new Set(keys).size !== keys.length) return false;
  return slots.every(
    (slot, index) => slot.kind !== 'occupied' || isReachable(slots, slot.key, index, strategy)
  );
};
