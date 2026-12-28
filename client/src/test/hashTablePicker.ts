import { expect } from 'vitest';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { VisualiserSession } from '@/visualiser/session';
import type {
  HashSlot,
  ProbingStrategy,
} from '@/visualiser-src/hash-table-visualiser/c/hashTableStep';
import GraphicalHashTable from '@/visualiser-src/hash-table-visualiser/data-structure/GraphicalHashTable';
import { chained, chains, describeChains, type Chains } from './chainedTables';
import { chainAnswer, chainsFrom } from './chainModel';
import { drawnChains } from './hashChains';
import { hashTableAnswer, tableFrom } from './hashTableModel';
import { CAPACITY, del, ins, pictureOf, table } from './hashTables';
import {
  allShownValues,
  boxGeometry,
  expectedValues,
  resetCanvases,
  show,
} from './hashTableVisualiser';

/**
 * Helpers for the hash table's strategy picker tests (11c in section 28 of docs/structs-compiler.md): the saved state of
 * a table of any strategy, worked out from the rules and not by the C the page runs, and sessions that run commands
 * as the page does.
 */

export type Strategy = ProbingStrategy | 'chaining';

export const STRATEGIES: Strategy[] = ['linear', 'quadratic', 'double', 'chaining'];

export const COMMAND: Record<Strategy, string> = {
  linear: 'switchToLinear',
  quadratic: 'switchToQuadratic',
  double: 'switchToDouble',
  chaining: 'switchToChaining',
};

/** The saved state of a probed table: a linear one is its bare slots. */
export const probed = (strategy: ProbingStrategy, slots: HashSlot[]): unknown =>
  strategy === 'linear' ? slots : { strategy, slots };

export const emptyOf = (strategy: Strategy): unknown =>
  strategy === 'chaining' ? chained(chains()) : probed(strategy, table());

/** The state after inserting `keys` in order, then deleting `deleted`, under `strategy`. */
export const builtOf = (
  strategy: Strategy,
  keys: readonly number[],
  deleted: readonly number[] = []
): unknown => {
  if (strategy === 'chaining') {
    const start = chainsFrom(keys);
    return chained(deleted.reduce((c, key) => chainAnswer(c, del(key)).chains, start));
  }
  const start = tableFrom(keys, strategy);
  return probed(
    strategy,
    deleted.reduce((slots, key) => hashTableAnswer(slots, del(key), strategy).slots, start)
  );
};

/** The first of `keys` that has no bucket when they are inserted in order under `strategy`. */
export const firstThatDoesNotFit = (
  strategy: Strategy,
  keys: readonly number[]
): number | undefined => {
  if (strategy === 'chaining') return undefined;
  return keys.find((key, i) => {
    const before = tableFrom(keys.slice(0, i), strategy);
    return hashTableAnswer(before, ins(key), strategy).steps.at(-1)?.kind === 'tableFull';
  });
};

/** 0, 11 and 22 share bucket 0, so each strategy places them its own way, and 5 and 16 share bucket 5. */
export const KEYS = [0, 11, 22, 5, 16];
/** KEYS with 11 deleted: a DEL in a probed table, a node gone from a chain. */
export const withDel = (strategy: Strategy) => builtOf(strategy, KEYS, [11]);

/** The strategy a saved state names. */
export const strategyIn = (state: unknown): string => {
  if (Array.isArray(state)) return 'linear';
  if (typeof state === 'object' && state !== null && 'strategy' in state)
    return String(state.strategy);
  return `<no strategy in ${show(state)}>`;
};

export const describeState = (state: unknown): string => {
  if (Array.isArray(state)) return `linear ${pictureOf(state as HashSlot[])}`;
  const s = state as { strategy?: string; slots?: HashSlot[]; chains?: Chains } | null | undefined;
  if (s?.slots) return `${s.strategy} ${pictureOf(s.slots)}`;
  if (s?.chains) return `${s.strategy} {${describeChains(s.chains).join('; ')}}`;
  return show(state);
};

/** The keys in a saved state, bucket by bucket, and each chain from its first node. */
export const keysIn = (state: unknown): number[] => {
  const s = state as { slots?: HashSlot[]; chains?: Chains };
  if (s.chains) return s.chains.flat();
  const slots = Array.isArray(state) ? (state as HashSlot[]) : (s.slots ?? []);
  return slots.flatMap((slot) => (slot.kind === 'occupied' ? [slot.key] : []));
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

/** Every bucket's `[data-hash-box]` position, rounded, to compare one drawing's layout with another's. */
export const bucketLayout = () =>
  Array.from({ length: CAPACITY }, (_, i) => {
    const box = boxGeometry(i);
    return box ? `${i}@(${Math.round(box.x)},${Math.round(box.y)})` : `${i}@<no box>`;
  });

/** Where a fresh GraphicalHashTable draws the buckets of an empty `strategy` table. Clears the canvas. */
export const freshEmptyLayout = (strategy: Strategy) => {
  resetCanvases();
  new GraphicalHashTable().restoreState(emptyOf(strategy));
  return bucketLayout();
};

/** What the canvas shows now: where the buckets are, their texts, and the chains. */
export const drawing = () => ({
  layout: bucketLayout(),
  values: allShownValues(),
  chains: drawnChains(),
});

/** Checks `seen` is an empty table laid out as `strategy`'s. Clears the canvas. */
export const expectDrawnEmpty = (
  seen: ReturnType<typeof drawing>,
  strategy: Strategy,
  what: string
) => {
  expect(seen.values, `${what}: no bucket should show a key or DEL`).toEqual(
    table().map(expectedValues)
  );
  expect(seen.chains, `${what}: no chain should show a node`).toEqual(describeChains(chains()));
  expect(
    seen.layout,
    `${what}: the buckets should be where a fresh empty ${strategy} table has them (a row for probing, a column for chaining)`
  ).toEqual(freshEmptyLayout(strategy));
};
