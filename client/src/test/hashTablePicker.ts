import { expect } from 'vitest';
import type { HashSlot, ProbingStrategy } from '@/Services/crumbs/crumbs';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { VisualiserSession } from '@/visualiser/session';
import GraphicalHashTable from '@/visualiser-src/hash-table-visualiser/data-structure/GraphicalHashTable';
import { chains, describeChains, drawnChains, wasmChainRun, type Chains } from './hashChains';
import {
  allShownValues,
  boxGeometry,
  CAPACITY,
  expectedValues,
  pictureOf,
  resetCanvases,
  show,
  table,
  wasmRun,
} from './hashTableVisualiser';

/**
 * Helpers for the hash table's strategy picker tests (docs/hash-table-v2.md, step 3b):
 * hashTablePicker.test.ts (commands, emptyVariantState, Clear and New) and hashTableSwitch.test.ts
 * (switching strategy). States are what GraphicalHashTable.snapshotState() returns (step 2b), built
 * through the real crumbs.wasm; sessions run commands as the page does.
 */

export type Strategy = ProbingStrategy | 'chaining';

export const STRATEGIES: Strategy[] = ['linear', 'quadratic', 'double', 'chaining'];

export const COMMAND: Record<Strategy, string> = {
  linear: 'switchToLinear',
  quadratic: 'switchToQuadratic',
  double: 'switchToDouble',
  chaining: 'switchToChaining',
};

/** What snapshotState() gives for a table of `strategy` (step 2b): bare slots for linear. */
export const stateOf = (strategy: Strategy, slots: HashSlot[], c: Chains): unknown => {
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

export const emptyOf = (strategy: Strategy) => stateOf(strategy, table(), chains());

/** The state after inserting `keys` in order (then deleting `deleted`) under `strategy`, from crumbs.wasm. */
export const builtOf = (strategy: Strategy, keys: number[], deleted: number[] = []): unknown => {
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
export const KEYS = [0, 11, 22, 5, 16];
export const withKeys = (strategy: Strategy) => builtOf(strategy, KEYS);
/** KEYS with 11 deleted: a DEL in an open-addressing table, an unlinked node in a chain. */
export const withDel = (strategy: Strategy) => builtOf(strategy, KEYS, [11]);

/** The strategy a snapshotState() shape names, as step 2b defines them. */
export const strategyIn = (state: unknown): string => {
  if (Array.isArray(state)) return 'linear';
  if (typeof state === 'object' && state !== null && 'strategy' in state) {
    return String((state as { strategy: unknown }).strategy);
  }
  return `<no strategy in ${show(state)}>`;
};

export const describeState = (state: unknown): string => {
  if (Array.isArray(state)) return `linear ${pictureOf(state as HashSlot[])}`;
  const s = state as { strategy?: string; slots?: HashSlot[]; chains?: Chains };
  if (s?.slots) return `${s.strategy} ${pictureOf(s.slots)}`;
  if (s?.chains) return `${s.strategy} {${describeChains(s.chains).join('; ')}}`;
  return show(state);
};

export const attach = (state: unknown, what: string) => {
  const session = new VisualiserSession();
  session.attach('Hash Tables', canvasThemes.light, { kind: 'state', state }, undefined, true);
  expect(
    session.state,
    `test setup: attaching ${what} (${describeState(state)}) should restore it`
  ).toEqual(state);
  return session;
};

/** Runs `command` through the session as the page does, then finishes the run. Returns what run() returned. */
export const runToEnd = (
  session: VisualiserSession,
  command: string,
  args: string[],
  what: string
) => {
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
export const bucketLayout = () =>
  Array.from({ length: CAPACITY }, (_, i) => {
    const box = boxGeometry(i);
    return box ? `${i}@(${Math.round(box.x)},${Math.round(box.y)})` : `${i}@<no box>`;
  });

/** The bucket layout a fresh GraphicalHashTable draws for an empty `strategy` table. */
export const freshEmptyLayout = (strategy: Strategy) => {
  resetCanvases();
  new GraphicalHashTable().restoreState(emptyOf(strategy));
  return bucketLayout();
};

/** What the canvas shows now: bucket layout, bucket texts and chains. Read before anything redraws. */
export const drawing = () => ({
  layout: bucketLayout(),
  values: allShownValues(),
  chains: drawnChains(),
});

export const NO_VALUES = table().map(expectedValues);
export const NO_CHAINS = describeChains(chains());

/** Checks the canvas shows an empty table laid out as `strategy`'s. Reads the canvas, then redraws it. */
export const expectDrawnEmpty = (
  seen: ReturnType<typeof drawing>,
  strategy: Strategy,
  what: string
) => {
  expect(seen.values, `${what}: no bucket should show a key or DEL`).toEqual(NO_VALUES);
  expect(seen.chains, `${what}: no chain should show a node`).toEqual(NO_CHAINS);
  expect(
    seen.layout,
    `${what}: the buckets should be laid out as a fresh empty ${strategy} table's (a row for probing, a column for chaining)`
  ).toEqual(freshEmptyLayout(strategy));
};

// New hash table: v1's random table, placed under the current strategy.

export const homeOf = (key: number) => ((key % CAPACITY) + CAPACITY) % CAPACITY;

/** The buckets `key` probes, in order, under an open-addressing strategy (docs/hash-table-v2.md, 2a). */
export const probeSequence = (strategy: ProbingStrategy, key: number): number[] => {
  const step = 7 - (((key % 7) + 7) % 7);
  return Array.from({ length: CAPACITY }, (_, i) => {
    const offset = strategy === 'linear' ? i : strategy === 'quadratic' ? i * i : i * step;
    return (homeOf(key) + offset) % CAPACITY;
  });
};

/** Keys not where `strategy` could have put them: on their own probe sequence, every bucket before it full. */
export const placementProblems = (strategy: ProbingStrategy, slots: HashSlot[]): string[] =>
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

export const chainProblems = (c: Chains): string[] =>
  c.flatMap((keys, bucket) =>
    keys
      .filter((key) => homeOf(key) !== bucket)
      .map((key) => `${key} is in chain ${bucket}, not ${homeOf(key)}`)
  );

export const slotsIn = (state: unknown): HashSlot[] =>
  Array.isArray(state) ? (state as HashSlot[]) : ((state as { slots?: HashSlot[] }).slots ?? []);

/** The keys in a snapshotState(), bucket by bucket (each chain from its start). */
export const keysIn = (state: unknown): number[] =>
  strategyIn(state) === 'chaining'
    ? (state as { chains: Chains }).chains.flat()
    : slotsIn(state).flatMap((slot) => (slot.kind === 'occupied' ? [slot.key] : []));

/** Everything wrong with `state` as New hash table's result under `strategy`. */
export const generatedProblems = (strategy: Strategy, state: unknown): string[] => {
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
