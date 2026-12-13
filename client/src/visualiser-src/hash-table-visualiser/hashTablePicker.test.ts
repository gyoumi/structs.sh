// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { HashSlot, ProbingStrategy } from '@/Services/crumbs/crumbs';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { VisualiserSession } from '@/visualiser/session';
import { chains, describeChains, drawnChains, wasmChainRun, type Chains } from '@/test/hashChains';
import {
  allShownValues,
  boxGeometry,
  CAPACITY,
  expectedValues,
  K,
  pictureOf,
  resetCanvases,
  setUpHashTableEnvironment,
  show,
  table,
  wasmRun,
} from '@/test/hashTableVisualiser';
import GraphicalHashTable from './data-structure/GraphicalHashTable';

/**
 * The hash table's side of the shared strategy picker (docs/hash-table-v2.md, step 3b):
 *
 * - four switch commands, kept out of the Operations menu;
 * - emptyVariantState(), so Clear (VisualiserController.clearDataStructure, which session.clear()
 *   calls) and New (generateDataStructure: clear, then generate) keep the strategy;
 * - New inserts v1's random keys (5 or 6 distinct keys 0–99, two sharing a home bucket) under the
 *   current strategy;
 * - a switch on an empty table changes the strategy, and a following insert uses it;
 * - until step 3c, a switch on a table with keys leaves the table and strategy as they were.
 *
 * Everything runs through VisualiserSession, as the page does, against the real crumbs.wasm.
 * Needs `pnpm run crumbs` first.
 */

setUpHashTableEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => setCanvasTheme());

type Strategy = ProbingStrategy | 'chaining';

const STRATEGIES: Strategy[] = ['linear', 'quadratic', 'double', 'chaining'];

const COMMAND: Record<Strategy, string> = {
  linear: 'switchToLinear',
  quadratic: 'switchToQuadratic',
  double: 'switchToDouble',
  chaining: 'switchToChaining',
};

/** What snapshotState() gives for a table of `strategy` (step 2b): bare slots for linear. */
const stateOf = (strategy: Strategy, slots: HashSlot[], c: Chains): unknown => {
  switch (strategy) {
    case 'linear':
      return slots;
    case 'quadratic':
    case 'double':
      return { strategy, slots };
    case 'chaining':
      return { strategy, chains: c };
    default:
      return strategy satisfies never;
  }
};

const emptyOf = (strategy: Strategy) => stateOf(strategy, table(), chains());

/** The state after inserting `keys` in order (then deleting `deleted`) under `strategy`, from crumbs.wasm. */
const builtOf = (strategy: Strategy, keys: number[], deleted: number[] = []): unknown => {
  if (strategy === 'chaining') {
    let c = chains();
    keys.forEach((key) => {
      c = wasmChainRun(c, { kind: 'insert', key }).chains;
    });
    deleted.forEach((key) => {
      c = wasmChainRun(c, { kind: 'delete', key }).chains;
    });
    return stateOf(strategy, table(), c);
  }
  let slots = table();
  keys.forEach((key) => {
    slots = wasmRun(slots, { kind: 'insert', key }, strategy).slots;
  });
  deleted.forEach((key) => {
    slots = wasmRun(slots, { kind: 'delete', key }, strategy).slots;
  });
  return stateOf(strategy, slots, chains());
};

/** 0, 11, 22 share bucket 0, so each strategy places them its own way; 5 and 16 share bucket 5. */
const KEYS = [0, 11, 22, 5, 16];
const withKeys = (strategy: Strategy) => builtOf(strategy, KEYS);
/** KEYS with 11 deleted: a DEL in an open-addressing table, an unlinked node in a chain. */
const withDel = (strategy: Strategy) => builtOf(strategy, KEYS, [11]);

/** The strategy a snapshotState() shape names, as step 2b defines them. */
const strategyIn = (state: unknown): string => {
  if (Array.isArray(state)) return 'linear';
  if (typeof state === 'object' && state !== null && 'strategy' in state) {
    return String((state as { strategy: unknown }).strategy);
  }
  return `<no strategy in ${show(state)}>`;
};

const describeState = (state: unknown): string => {
  if (Array.isArray(state)) return `linear ${pictureOf(state as HashSlot[])}`;
  const s = state as { strategy?: string; slots?: HashSlot[]; chains?: Chains };
  if (s?.slots) return `${s.strategy} ${pictureOf(s.slots)}`;
  if (s?.chains) return `${s.strategy} {${describeChains(s.chains).join('; ')}}`;
  return show(state);
};

const attach = (state: unknown, what: string) => {
  const session = new VisualiserSession();
  session.attach('Hash Tables', canvasThemes.light, { kind: 'state', state }, undefined, true);
  expect(
    session.state,
    `test setup: attaching ${what} (${describeState(state)}) should restore it`
  ).toEqual(state);
  return session;
};

/** Runs `command` through the session as the page does, then finishes the run. Returns what run() returned. */
const runToEnd = (session: VisualiserSession, command: string, args: string[], what: string) => {
  let returned: string | undefined;
  let thrown: unknown;
  try {
    returned = session.run(command, args);
  } catch (error) {
    thrown = error;
  }
  expect(
    thrown === undefined ? 'nothing' : String(thrown),
    `${what}: session.run('${command}', ${show(args)}) should not throw`
  ).toBe('nothing');
  session.finish();
  return returned;
};

/** Every bucket's [data-hash-box] position, rounded, to compare one drawing's layout with another's. */
const bucketLayout = () =>
  Array.from({ length: CAPACITY }, (_, i) => {
    const box = boxGeometry(i);
    return box ? `${i}@(${Math.round(box.x)},${Math.round(box.y)})` : `${i}@<no box>`;
  });

/** The bucket layout a fresh GraphicalHashTable draws for an empty `strategy` table. */
const freshEmptyLayout = (strategy: Strategy) => {
  resetCanvases();
  new GraphicalHashTable().restoreState(emptyOf(strategy));
  return bucketLayout();
};

/** What the canvas shows now: bucket layout, bucket texts and chains. Read before anything redraws. */
const drawing = () => ({ layout: bucketLayout(), values: allShownValues(), chains: drawnChains() });

const NO_VALUES = table().map(expectedValues);
const NO_CHAINS = describeChains(chains());

/** Checks the canvas shows an empty table laid out as `strategy`'s. Reads the canvas, then redraws it. */
const expectDrawnEmpty = (seen: ReturnType<typeof drawing>, strategy: Strategy, what: string) => {
  expect(seen.values, `${what}: no bucket should show a key or DEL`).toEqual(NO_VALUES);
  expect(seen.chains, `${what}: no chain should show a node`).toEqual(NO_CHAINS);
  expect(
    seen.layout,
    `${what}: the buckets should be laid out as a fresh empty ${strategy} table's (a row for probing, a column for chaining)`
  ).toEqual(freshEmptyLayout(strategy));
};

// ---------------------------------------------------------------------------------------------

describe('GraphicalHashTable commands', () => {
  it('documentation: insert, search and delete take a value and stay in the menu; the four switches take none and stay out of it', () => {
    resetCanvases();
    const { documentation } = new GraphicalHashTable();
    const want: Record<string, { args: string[]; hidden: boolean }> = {
      insert: { args: ['value'], hidden: false },
      search: { args: ['value'], hidden: false },
      delete: { args: ['value'], hidden: false },
      switchToLinear: { args: [], hidden: true },
      switchToQuadratic: { args: [], hidden: true },
      switchToDouble: { args: [], hidden: true },
      switchToChaining: { args: [], hidden: true },
    };
    expect(
      Object.keys(documentation).sort(),
      `GraphicalHashTable documentation commands, got ${show(Object.keys(documentation))}`
    ).toEqual(Object.keys(want).sort());
    const ids = Object.entries(want).map(([command, { args, hidden }]) => {
      const usage = documentation[command];
      expect(usage, `documentation.${command} should exist`).toBeDefined();
      expect(usage.args, `documentation.${command}.args should be ${show(args)}`).toEqual(args);
      expect(
        usage.description.trim().length > 0,
        `documentation.${command}.description should be non-empty, got ${show(usage.description)}`
      ).toBe(true);
      expect(
        usage.menu === 'hidden',
        `documentation.${command}.menu should ${hidden ? '' : 'not '}be 'hidden', got ${show(usage.menu)}`
      ).toBe(hidden);
      return usage.id;
    });
    expect(new Set(ids).size, `the seven command ids should all differ, got ${show(ids)}`).toBe(7);
  });
});

describe('GraphicalHashTable.emptyVariantState() keeps the strategy and nothing else', () => {
  const CASES = STRATEGIES.flatMap((strategy) => [
    { strategy, build: emptyOf, what: 'empty' },
    { strategy, build: withKeys, what: `holding ${KEYS.join(', ')}` },
    { strategy, build: withDel, what: `holding ${KEYS.join(', ')}, 11 deleted` },
  ]);

  it.each(CASES)(
    'on a $strategy table $what: restoring it into a fresh table gives an empty $strategy table',
    ({ strategy, build, what }) => {
      const state = build(strategy);
      const hashTable = new GraphicalHashTable();
      hashTable.restoreState(state);
      const label = `a ${strategy} table ${what} (${describeState(state)}), emptyVariantState()`;
      const empty = hashTable.emptyVariantState();
      expect(hashTable.snapshotState(), `${label}: the table itself should be unchanged`).toEqual(
        state
      );

      resetCanvases();
      const fresh = new GraphicalHashTable();
      fresh.restoreState(empty);
      const restored = `${label} gave ${show(empty)}; a fresh GraphicalHashTable restoreState() of it`;
      expect(
        fresh.snapshotState(),
        `${restored}: want an empty ${strategy} table, ${describeState(emptyOf(strategy))}`
      ).toEqual(emptyOf(strategy));
      expect(fresh.data, `${restored}: data`).toEqual([]);
    }
  );
});

describe('Clear keeps the strategy', () => {
  it.each(STRATEGIES)(
    'session.clear() on a %s table that has run insert(33) leaves an empty table of that strategy',
    (strategy) => {
      const start = withDel(strategy);
      const what = `a ${strategy} table (${describeState(start)}) after insert(33)`;
      const session = attach(start, `a ${strategy} table`);
      expect(runToEnd(session, 'insert', ['33'], what), `${what}: run('insert', ['33'])`).toBe('');
      session.clear();
      expect(
        session.state,
        `${what}, then session.clear(): want an empty ${strategy} table, got ${describeState(session.state)}`
      ).toEqual(emptyOf(strategy));
      expect(session.data, `${what}, then session.clear(): data`).toEqual([]);
      expectDrawnEmpty(drawing(), strategy, `${what}, then session.clear()`);
      session.dispose();
    }
  );
});

// ---------------------------------------------------------------------------------------------
// New hash table: v1's random table, placed under the current strategy.

const homeOf = (key: number) => ((key % CAPACITY) + CAPACITY) % CAPACITY;

/** The buckets `key` probes, in order, under an open-addressing strategy (docs/hash-table-v2.md, 2a). */
const probeSequence = (strategy: ProbingStrategy, key: number): number[] => {
  const step = 7 - (((key % 7) + 7) % 7);
  return Array.from({ length: CAPACITY }, (_, i) => {
    const offset = strategy === 'linear' ? i : strategy === 'quadratic' ? i * i : i * step;
    return (homeOf(key) + offset) % CAPACITY;
  });
};

/** Keys not where `strategy` could have put them: on their own probe sequence, every bucket before it full. */
const placementProblems = (strategy: ProbingStrategy, slots: HashSlot[]): string[] =>
  slots.flatMap((slot, index) => {
    if (slot.kind !== 'occupied') return [];
    const sequence = probeSequence(strategy, slot.key);
    const at = sequence.indexOf(index);
    if (at < 0) {
      return [
        `${slot.key} in bucket ${index} is not on its ${strategy} probe sequence ${show(sequence)}`,
      ];
    }
    const emptyBefore = sequence.slice(0, at).filter((b) => slots[b].kind === 'empty');
    return emptyBefore.length > 0
      ? [
          `${slot.key} in bucket ${index} (probe ${at + 1} of ${show(sequence)}) passed empty bucket(s) ${show(emptyBefore)}`,
        ]
      : [];
  });

const chainProblems = (c: Chains): string[] =>
  c.flatMap((keys, bucket) =>
    keys
      .filter((key) => homeOf(key) !== bucket)
      .map((key) => `${key} is in chain ${bucket}, not ${homeOf(key)}`)
  );

const slotsIn = (state: unknown): HashSlot[] =>
  Array.isArray(state) ? (state as HashSlot[]) : ((state as { slots?: HashSlot[] }).slots ?? []);

/** The keys in a snapshotState(), bucket by bucket (each chain from its start). */
const keysIn = (state: unknown): number[] =>
  strategyIn(state) === 'chaining'
    ? (state as { chains: Chains }).chains.flat()
    : slotsIn(state).flatMap((slot) => (slot.kind === 'occupied' ? [slot.key] : []));

/** Everything wrong with `state` as New hash table's result under `strategy`. */
const generatedProblems = (strategy: Strategy, state: unknown): string[] => {
  if (strategyIn(state) !== strategy) {
    return [`want a ${strategy} table, got ${strategyIn(state)}: ${describeState(state)}`];
  }
  const keys = keysIn(state);
  const problems: string[] = [];
  if (strategy === 'chaining') {
    problems.push(...chainProblems((state as { chains: Chains }).chains));
  } else {
    const slots = slotsIn(state);
    if (slots.some((slot) => slot.kind === 'tombstone')) problems.push('has a DEL');
    problems.push(...placementProblems(strategy, slots));
  }
  if (keys.length < 5 || keys.length > 6) problems.push(`${keys.length} keys, want 5 or 6`);
  if (new Set(keys).size !== keys.length) problems.push(`keys repeat: ${show(keys)}`);
  if (!keys.every((k) => Number.isInteger(k) && k >= 0 && k <= 99)) {
    problems.push(`keys outside 0..99: ${show(keys)}`);
  }
  const homes = keys.map(homeOf);
  if (new Set(homes).size === homes.length)
    problems.push(`no two keys share key % 11: homes ${show(homes)}`);
  return problems;
};

describe('New hash table keeps the strategy', () => {
  const RUNS = 20;

  it.each(STRATEGIES)(
    `session.generate() ${RUNS} times on a %s table gives v1's random table placed by that strategy`,
    (strategy) => {
      const start = withKeys(strategy);
      const session = attach(start, `a ${strategy} table`);
      for (let run = 1; run <= RUNS; run += 1) {
        session.generate();
        const { state } = session;
        const label = `attached to ${describeState(start)}, session.generate() run ${run} gave ${describeState(state)}`;
        const problems = generatedProblems(strategy, state);
        expect(problems, `${label}: problems ${show(problems)}`).toEqual([]);
        expect(
          [...session.data].sort((a, b) => a - b),
          `${label}: session.data should be the table's keys`
        ).toEqual(keysIn(state).sort((a, b) => a - b));
      }
      session.dispose();
    }
  );
});

// ---------------------------------------------------------------------------------------------
// Switching strategy.

describe('a switch on an empty table changes the strategy', () => {
  const PAIRS = STRATEGIES.flatMap((from) =>
    STRATEGIES.map((to) => ({ from, to, command: COMMAND[to] }))
  );

  it.each(PAIRS)(
    "session.run('$command') on an empty $from table gives an empty $to table, drawn as one",
    ({ from, to, command }) => {
      const what = `an empty ${from} table, run('${command}') then finish()`;
      const session = attach(emptyOf(from), `an empty ${from} table`);
      expect(
        runToEnd(session, command, [], what),
        `${what}: run() should return '' (no error)`
      ).toBe('');
      const seen = drawing();
      expect(
        session.state,
        `${what}: want an empty ${to} table, got ${describeState(session.state)}`
      ).toEqual(emptyOf(to));
      expect(session.data, `${what}: data`).toEqual([]);
      session.dispose();
      expectDrawnEmpty(seen, to, what);
    }
  );

  it.each([
    {
      from: 'linear' as Strategy,
      to: 'double' as Strategy,
      keys: [0, 11],
      want: '11 in bucket 3 (h₂(11) = 7 − 11 % 7 = 3), not 1 as linear probing puts it',
      check: (state: unknown) => (state as { slots?: HashSlot[] }).slots?.[3],
      expected: K(11),
    },
    {
      from: 'linear' as Strategy,
      to: 'quadratic' as Strategy,
      keys: [0, 11, 22],
      want: '22 in bucket 4 (0 + 2²), not 2 as linear probing puts it',
      check: (state: unknown) => (state as { slots?: HashSlot[] }).slots?.[4],
      expected: K(22),
    },
    {
      from: 'linear' as Strategy,
      to: 'chaining' as Strategy,
      keys: [0, 11],
      want: '0 then 11 in chain 0',
      check: (state: unknown) => (state as { chains?: Chains }).chains?.[0],
      expected: [0, 11],
    },
    {
      from: 'chaining' as Strategy,
      to: 'linear' as Strategy,
      keys: [0, 11, 22],
      want: '22 in bucket 2 (0 + 2)',
      check: (state: unknown) => (Array.isArray(state) ? (state as HashSlot[])[2] : undefined),
      expected: K(22),
    },
    {
      from: 'double' as Strategy,
      to: 'quadratic' as Strategy,
      keys: [0, 11, 22],
      want: '22 in bucket 4 (0 + 2²), not 6 as double hashing puts it',
      check: (state: unknown) => (state as { slots?: HashSlot[] }).slots?.[4],
      expected: K(22),
    },
  ])(
    'after switching an empty $from table to $to, inserting $keys probes by $to: $want',
    ({ from, to, keys, want, check, expected }) => {
      const session = attach(emptyOf(from), `an empty ${from} table`);
      const switched = `an empty ${from} table, run('${COMMAND[to]}')`;
      expect(runToEnd(session, COMMAND[to], [], switched), `${switched}: run()`).toBe('');
      keys.forEach((key) => {
        expect(
          runToEnd(session, 'insert', [String(key)], `${switched}, insert(${key})`),
          `${switched}, insert(${key}): run()`
        ).toBe('');
      });
      const what = `${switched}, then insert ${keys.join(', ')}, gave ${describeState(session.state)}`;
      expect(check(session.state), `${what}: want ${want}`).toEqual(expected);
      expect(
        session.state,
        `${what}: want the ${to} table crumbs.wasm builds from ${keys.join(', ')}`
      ).toEqual(builtOf(to, keys));
      session.dispose();
    }
  );

  it.each(STRATEGIES.filter((s) => s !== 'linear'))(
    'after switching an empty linear table to %s, Clear and New keep that strategy',
    (to) => {
      const session = attach(emptyOf('linear'), 'an empty linear table');
      const switched = `an empty linear table, run('${COMMAND[to]}')`;
      expect(runToEnd(session, COMMAND[to], [], switched), `${switched}: run()`).toBe('');
      session.generate();
      const problems = generatedProblems(to, session.state);
      expect(
        problems,
        `${switched}, then session.generate() gave ${describeState(session.state)}: problems ${show(problems)}`
      ).toEqual([]);
      session.clear();
      expect(
        session.state,
        `${switched}, then generate() and clear(): want an empty ${to} table, got ${describeState(session.state)}`
      ).toEqual(emptyOf(to));
      session.dispose();
    }
  );
});

describe('3b interim, replaced by 3c: a switch on a table with keys leaves it as it was', () => {
  const PAIRS = STRATEGIES.flatMap((from) =>
    STRATEGIES.filter((to) => to !== from).map((to) => ({ from, to, command: COMMAND[to] }))
  );

  it.each(PAIRS)(
    "[3b interim] session.run('$command') on a $from table with keys changes neither the table nor its strategy",
    ({ from, command }) => {
      const start = withDel(from);
      const what = `a ${from} table ${describeState(start)}, run('${command}') then finish() (3b: re-inserting is step 3c's)`;
      const session = attach(start, `a ${from} table`);
      runToEnd(session, command, [], what);
      expect(session.state, `${what}: snapshot, strategy and keys unchanged`).toEqual(start);
      const seen = drawing();
      if (from === 'chaining') {
        expect(seen.chains, `${what}: chains drawn unchanged`).toEqual(
          describeChains((start as { chains: Chains }).chains)
        );
      } else {
        expect(seen.values, `${what}: buckets drawn unchanged`).toEqual(
          slotsIn(start).map(expectedValues)
        );
      }
      session.dispose();
    }
  );
});
