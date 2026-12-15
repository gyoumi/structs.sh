// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { HashSlot, ProbingStrategy } from '@/Services/crumbs/crumbs';
import { chains, wasmChainRun, type Chains } from '@/test/hashChains';
import {
  resetCanvases,
  setUpHashTableEnvironment,
  show,
  table,
  wasmRun,
} from '@/test/hashTableVisualiser';
import GraphicalHashTable from '@/visualiser-src/hash-table-visualiser/data-structure/GraphicalHashTable';
import { findTopic, operationLabel, type Topic, type TopicSlug } from './topics';

/**
 * The hash table's collision strategy picker as the topic declares it (docs/hash-table-v2.md, step
 * 3b): `Topic.variants` names the picker "Collision strategy", lists Linear probing, Quadratic
 * probing, Double hashing and Separate chaining with their switch commands, and reads the current
 * strategy from what GraphicalHashTable.snapshotState() returns. The switches are narrated as
 * "Switch to" plus the option's label in lower case (step 3a's reading of the plan). The topics
 * with one version (linked lists, trees, sorting) declare none; other topics, such as the heap, may
 * declare their own. Needs `pnpm run crumbs` first.
 */

setUpHashTableEnvironment();

beforeEach(() => resetCanvases());

type Strategy = ProbingStrategy | 'chaining';

const hashTables = (): Topic => {
  const topic = findTopic('hash-tables');
  if (!topic) throw new Error("findTopic('hash-tables') found no topic");
  return topic;
};

/** The option the picker should show for each strategy, in the picker's order. */
const OPTIONS: { strategy: Strategy; label: string; command: string; narration: string }[] = [
  {
    strategy: 'linear',
    label: 'Linear probing',
    command: 'switchToLinear',
    narration: 'Switch to linear probing',
  },
  {
    strategy: 'quadratic',
    label: 'Quadratic probing',
    command: 'switchToQuadratic',
    narration: 'Switch to quadratic probing',
  },
  {
    strategy: 'double',
    label: 'Double hashing',
    command: 'switchToDouble',
    narration: 'Switch to double hashing',
  },
  {
    strategy: 'chaining',
    label: 'Separate chaining',
    command: 'switchToChaining',
    narration: 'Switch to separate chaining',
  },
];

const labelOf = (strategy: Strategy) =>
  OPTIONS.find((option) => option.strategy === strategy)?.label ?? strategy;

/** The value hash-tables' variants give the option labelled `label`, or a note when there's none. */
const valueOf = (label: string): string => {
  const option = hashTables().variants?.options.find((o) => o.label === label);
  return option ? option.value : `<no option labelled ${label}>`;
};

const insertAll = (strategy: ProbingStrategy, keys: number[]): HashSlot[] =>
  keys.reduce<HashSlot[]>(
    (slots, key) => wasmRun(slots, { kind: 'insert', key }, strategy).slots,
    table()
  );

const chainAll = (keys: number[]): Chains =>
  keys.reduce<Chains>((c, key) => wasmChainRun(c, { kind: 'insert', key }).chains, chains());

/** A real snapshotState() of a GraphicalHashTable holding `keys` (deleting `deleted` after) under `strategy`. */
const snapshotOf = (strategy: Strategy, keys: number[], deleted: number[] = []): unknown => {
  resetCanvases();
  const hashTable = new GraphicalHashTable();
  if (strategy === 'chaining') {
    const built = deleted.reduce<Chains>(
      (c, key) => wasmChainRun(c, { kind: 'delete', key }).chains,
      chainAll(keys)
    );
    hashTable.loadChains(built);
  } else {
    const built = deleted.reduce<HashSlot[]>(
      (slots, key) => wasmRun(slots, { kind: 'delete', key }, strategy).slots,
      insertAll(strategy, keys)
    );
    hashTable.loadSlots(built, strategy);
  }
  return hashTable.snapshotState();
};

const STRATEGIES: Strategy[] = ['linear', 'quadratic', 'double', 'chaining'];

describe('the hash-tables topic declares its collision strategies as variants', () => {
  it('names the picker "Collision strategy"', () => {
    expect(
      hashTables().variants?.label,
      "findTopic('hash-tables').variants.label (the picker's accessible name)"
    ).toBe('Collision strategy');
  });

  it('lists Linear probing, Quadratic probing, Double hashing and Separate chaining, in that order, each with its switch command', () => {
    const options = hashTables().variants?.options ?? [];
    expect(
      options.map(({ label, command }) => `${label}:${command}`),
      `findTopic('hash-tables').variants.options as label:command, got ${show(options)}`
    ).toEqual(OPTIONS.map(({ label, command }) => `${label}:${command}`));
    const values = options.map((option) => option.value);
    expect(
      new Set(values).size,
      `findTopic('hash-tables').variants.options values should all differ, got ${show(values)}`
    ).toBe(OPTIONS.length);
  });

  it('labels each switch command for the narration as "Switch to" plus the option in lower case', () => {
    OPTIONS.forEach(({ command, narration, label }) => {
      expect(
        operationLabel(hashTables(), command),
        `operationLabel(hash-tables, '${command}'): "Switch to" + "${label}" in lower case`
      ).toBe(narration);
    });
  });

  it('keeps insert, search and delete labelled as before', () => {
    const labels = ['insert', 'search', 'delete'].map((command) =>
      operationLabel(hashTables(), command)
    );
    expect(labels, "operationLabel(hash-tables, 'insert' | 'search' | 'delete')").toEqual([
      'Insert',
      'Search',
      'Delete',
    ]);
  });

  it('linked lists, binary search trees, AVL trees and sorting declare no variants, so the header shows them no picker', () => {
    const NO_PICKER: TopicSlug[] = [
      'linked-lists',
      'binary-search-trees',
      'avl-trees',
      'sorting-algorithms',
    ];
    NO_PICKER.forEach((slug) => {
      const topic = findTopic(slug);
      expect(topic, `findTopic('${slug}') should find the topic`).toBeDefined();
      expect(
        topic?.variants,
        `findTopic('${slug}').variants: ${slug} has one version, so it should declare no variants and the header should show it no picker (other topics, such as the heap, may declare their own)`
      ).toBe(undefined);
    });
  });
});

describe("variants.current() reads the strategy from GraphicalHashTable's snapshotState()", () => {
  const CASES: { strategy: Strategy; keys: number[]; deleted?: number[]; what: string }[] =
    STRATEGIES.flatMap((strategy) => [
      { strategy, keys: [], what: 'empty' },
      { strategy, keys: [0, 11, 22, 5], what: 'holding 0, 11, 22, 5' },
      {
        strategy,
        keys: [0, 11, 22, 5],
        deleted: [11],
        what: 'holding 0, 11, 22, 5, then 11 deleted',
      },
    ]);

  it.each(CASES)(
    'a $strategy table $what reads as its option',
    ({ strategy, keys, deleted, what }) => {
      const snapshot = snapshotOf(strategy, keys, deleted);
      expect(
        hashTables().variants?.current(snapshot),
        `variants.current(snapshotState() of a ${strategy} table ${what} = ${show(snapshot)}): want the value of "${labelOf(strategy)}"`
      ).toBe(valueOf(labelOf(strategy)));
    }
  );

  it.each([
    { state: undefined, what: 'undefined' },
    { state: null, what: 'null' },
    { state: [1, 2, 3], what: 'a list of three numbers (another topic’s values)' },
    { state: table().slice(0, 10), what: 'ten empty buckets, one short of a table' },
    { state: { strategy: 'cuckoo', slots: table() }, what: 'an unknown strategy' },
    { state: { strategy: 'quadratic', chains: chains() }, what: 'quadratic with chains, no slots' },
    { state: { order: 'min', items: [] }, what: 'a heap state' },
  ])(
    'anything that is no hash table state, such as $what, reads as undefined',
    ({ state, what }) => {
      expect(
        typeof hashTables().variants?.current,
        "findTopic('hash-tables').variants.current should be a function"
      ).toBe('function');
      expect(
        hashTables().variants?.current(state),
        `variants.current(${what}: ${show(state)}) should be undefined (it can't tell)`
      ).toBe(undefined);
    }
  );
});
