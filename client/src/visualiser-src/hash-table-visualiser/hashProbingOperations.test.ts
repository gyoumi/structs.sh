// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HashOp, HashSlot, ProbingStrategy } from '@/Services/challenges/challenges';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import {
  allShownValues,
  expectedValues,
  K,
  pictureOf,
  play,
  resetCanvases,
  setUpHashTableEnvironment,
  show,
  stepBothWaysProblems,
  T,
  table,
  wasmRun,
  withFrameClock,
  wrapShown,
} from '@/test/hashTableVisualiser';
import { litRoles, pointerProblem, stopProblems, wrapStepIndices } from '@/test/hashTableLook';
import HashTableAnimationProducer from './animation-producer/HashTableAnimationProducer';
import GraphicalHashTable from './data-structure/GraphicalHashTable';
import { insertCodeSnippet } from './util/codeSnippets';
import type { ProbingTableState } from './util/probingState';
import { snippetFor } from './util/stepLines';

/**
 * Quadratic probing and double hashing played through GraphicalHashTable and VisualiserController
 * (docs/hash-table-v2.md, step 2b), each operation checked stop by stop against the real
 * challenges.wasm step log: the C line, lit buckets, pointer and wrap arc. They draw with v1's
 * parts; only the probe sequence and the C code differ. Re-theming them is in
 * hashProbingRetheme.test.ts. Needs `pnpm run challenges` first.
 */

setUpHashTableEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => {
  vi.restoreAllMocks();
  setCanvasTheme();
});

type Probing = Exclude<ProbingStrategy, 'linear'>;

const ins = (key: number): HashOp => ({ kind: 'insert', key });
const find = (key: number): HashOp => ({ kind: 'search', key });
const del = (key: number): HashOp => ({ kind: 'delete', key });

/** The line that computes the probe, which tells the strategies' C apart. */
const PROBE_LINE: Record<Probing, string> = {
  quadratic: 'int idx = (start + i * i) % ht->size;',
  double: 'int idx = (start + i * step) % ht->size;',
};

/** 0, 11, 22, 33, 44 (all hash to 0) where quadratic probing puts them: 0, 1, 4, 9, 5. */
const Q_COLLIDE = table({ 0: K(0), 1: K(11), 4: K(22), 5: K(44), 9: K(33) });
/** Q_COLLIDE plus 55 in 3: every bucket 0 + i² reaches is full, 2, 6, 7, 8 and 10 are empty. */
const Q_FULL = table({ 0: K(0), 1: K(11), 3: K(55), 4: K(22), 5: K(44), 9: K(33) });
/** Q_FULL with a DEL in 3 for 55: 0 + i² reaches 3 on probes 6 and 7, back to back. */
const Q_REVISIT_NEXT = table({ 0: K(0), 1: K(11), 3: T, 4: K(22), 5: K(44), 9: K(33) });
/** Q_FULL with a DEL in 1 for 11: 0 + i² reaches 1 on probes 2 and 11. */
const Q_REVISIT_LATER = table({ 0: K(0), 1: T, 3: K(55), 4: K(22), 5: K(44), 9: K(33) });
const Q_DEL = table({ 0: K(0), 1: T, 4: K(22) });
const Q_TWO_DEL = table({ 0: K(0), 1: T, 4: T });
/** 12 in 1 and 6 in 6; 23 hashes to 1 with step 7 - 23 % 7 = 5. */
const D_HOP = table({ 1: K(12), 6: K(6) });
/** 11 and 88 both hash to 0 with step 3, probing 0, 3, 6, 9. */
const D_DEL = table({ 0: K(0), 3: T, 6: K(11) });
const D_TWO_DEL = table({ 0: K(0), 3: T, 6: T });
const FULL = Array.from({ length: 11 }, (_, i) => K(i));

type Case = {
  label: string;
  strategy: Probing;
  start: HashSlot[];
  op: HashOp;
  order: number[];
  terminal: string;
  wraps: string[];
};

const CASES: Case[] = [
  {
    label: 'quadratic insert 55 past 0, 1, 4, 9, 5 into 3',
    strategy: 'quadratic',
    start: Q_COLLIDE,
    op: ins(55),
    order: [0, 1, 4, 9, 5, 3],
    terminal: 'place',
    wraps: ['9 → 5', '5 → 3'],
  },
  {
    label: 'quadratic insert 66: table full with 5 empty buckets left',
    strategy: 'quadratic',
    start: Q_FULL,
    op: ins(66),
    order: [0, 1, 4, 9, 5, 3, 3, 5, 9, 4, 1],
    terminal: 'tableFull',
    wraps: ['9 → 5', '5 → 3', '9 → 4', '4 → 1'],
  },
  {
    label: 'quadratic search 66 misses after 11 probes',
    strategy: 'quadratic',
    start: Q_FULL,
    op: find(66),
    order: [0, 1, 4, 9, 5, 3, 3, 5, 9, 4, 1],
    terminal: 'notFound',
    wraps: ['9 → 5', '5 → 3', '9 → 4', '4 → 1'],
  },
  {
    label: 'quadratic search 22 past the DEL in 1',
    strategy: 'quadratic',
    start: Q_DEL,
    op: find(22),
    order: [0, 1, 4],
    terminal: 'found',
    wraps: [],
  },
  {
    label: 'quadratic delete 22 past the DEL in 1',
    strategy: 'quadratic',
    start: Q_DEL,
    op: del(22),
    order: [0, 1, 4],
    terminal: 'markTombstone',
    wraps: [],
  },
  {
    label: 'quadratic insert 44 reuses the first DEL (1, not 4)',
    strategy: 'quadratic',
    start: Q_TWO_DEL,
    op: ins(44),
    order: [0, 1, 4, 9],
    terminal: 'place',
    wraps: [],
  },
  {
    label: 'double insert 23 probes 1, 6, 0',
    strategy: 'double',
    start: D_HOP,
    op: ins(23),
    order: [1, 6, 0],
    terminal: 'place',
    wraps: ['6 → 0'],
  },
  {
    label: 'double search 11 past the DEL in 3',
    strategy: 'double',
    start: D_DEL,
    op: find(11),
    order: [0, 3, 6],
    terminal: 'found',
    wraps: [],
  },
  {
    label: 'double delete 11 past the DEL in 3',
    strategy: 'double',
    start: D_DEL,
    op: del(11),
    order: [0, 3, 6],
    terminal: 'markTombstone',
    wraps: [],
  },
  {
    label: 'double insert 88 reuses the first DEL (3, not 6)',
    strategy: 'double',
    start: D_TWO_DEL,
    op: ins(88),
    order: [0, 3, 6, 9],
    terminal: 'place',
    wraps: [],
  },
  {
    label: 'double insert 23 into a full table visits all 11 buckets',
    strategy: 'double',
    start: FULL,
    op: ins(23),
    order: [1, 6, 0, 5, 10, 4, 9, 3, 8, 2, 7],
    terminal: 'tableFull',
    wraps: ['6 → 0', '10 → 4', '9 → 3', '8 → 2'],
  },
  {
    label: 'quadratic insert 66 visits the DEL in 3 twice in a row, then places it there',
    strategy: 'quadratic',
    start: Q_REVISIT_NEXT,
    op: ins(66),
    order: [0, 1, 4, 9, 5, 3, 3, 5, 9, 4, 1],
    terminal: 'place',
    wraps: ['9 → 5', '5 → 3', '9 → 4', '4 → 1'],
  },
  {
    label: 'quadratic insert 66 visits the DEL in 1 on probes 2 and 11, then places it there',
    strategy: 'quadratic',
    start: Q_REVISIT_LATER,
    op: ins(66),
    order: [0, 1, 4, 9, 5, 3, 3, 5, 9, 4, 1],
    terminal: 'place',
    wraps: ['9 → 5', '5 → 3', '9 → 4', '4 → 1'],
  },
];

const describeOp = ({ kind, key }: HashOp) => `${kind}(${key})`;

const runCase = (c: Case) => {
  const hashTable = new GraphicalHashTable();
  hashTable.loadSlots(c.start, c.strategy);
  const wasm = wasmRun(c.start, c.op, c.strategy);
  const producer = hashTable[c.op.kind](c.op.key);
  return { hashTable, wasm, producer };
};

describe.each(CASES)('$label', (c) => {
  const name = `${c.strategy} ${pictureOf(c.start)} ${describeOp(c.op)}`;

  it('fixture check: the wasm probes the expected buckets and ends as expected', () => {
    const wasm = wasmRun(c.start, c.op, c.strategy);
    const probed = wasm.steps.flatMap((s) => (s.kind === 'probe' ? [s.index] : []));
    expect(probed, `fixture check: wasm ${name} probe order`).toEqual(c.order);
    expect(wasm.steps.at(-1)?.kind, `fixture check: wasm ${name} last step`).toBe(c.terminal);
    const wraps = wrapStepIndices(wasm.steps).map((i) => {
      const [prev, step] = [wasm.steps[i - 1], wasm.steps[i]];
      return prev.kind === 'probe' && step.kind === 'probe' ? `${prev.index} → ${step.index}` : '?';
    });
    expect(wraps, `fixture check: wasm ${name} probes that move left`).toEqual(c.wraps);
  });

  it('keeps the strategy and the wasm result as the table state, and returns a HashTableAnimationProducer', () => {
    const { hashTable, wasm, producer } = runCase(c);
    expect(
      producer instanceof HashTableAnimationProducer,
      `${name}: returns a HashTableAnimationProducer`
    ).toBe(true);
    expect(
      hashTable.snapshotState(),
      `${name}: snapshotState() after the call should be { strategy: '${c.strategy}', slots: ${pictureOf(wasm.slots)} } (the wasm's result)`
    ).toEqual({ strategy: c.strategy, slots: wasm.slots });
  });

  it("shows the strategy's own C code", () => {
    const { producer } = runCase(c);
    expect(
      producer.code.includes(PROBE_LINE[c.strategy]),
      `${name}: producer.code should contain "${PROBE_LINE[c.strategy]}"; got:\n${producer.code}`
    ).toBe(true);
    expect(
      producer.code,
      `${name}: producer.code should be snippetFor('${c.op.kind}', '${c.strategy}')`
    ).toBe(snippetFor(c.op.kind, c.strategy));
  });

  it('each stop pairs with its wasm step: C statement, lit buckets, pointer and wrap arc', () => {
    const { wasm, producer } = runCase(c);
    const controller = play(producer);
    expect(
      controller.stepTimes.length,
      `${name}: one stepTimes stop per wasm step ${show(wasm.steps.map((s) => s.kind))}; stepTimes ${show(controller.stepTimes)}`
    ).toBe(wasm.steps.length);
    expect(
      stopProblems(controller, wasm.steps),
      `${name}: at each controller.stepTimes[i], what the canvas and code panel show for wasm.steps[i] (wrap arc shown exactly on ${show(c.wraps)})`
    ).toEqual([]);
    expect(
      controller.counterAt(controller.duration),
      `${name}: the probe count at the end should be the wasm's ${wasm.probes}`
    ).toBe(wasm.probes);
  });

  it('stepForwards() stops at each next stop and stepBackwards() returns to the stop before', () => {
    withFrameClock(() => {
      const { producer } = runCase(c);
      const controller = play(producer);
      expect(
        stepBothWaysProblems(controller, 3),
        `${name}: from 0, three stepForwards() presses then three stepBackwards(); stepTimes ${show(controller.stepTimes)}`
      ).toEqual([]);
    });
  });

  it('ends showing the result, and seekTime(0) shows the start again', () => {
    const { wasm, producer } = runCase(c);
    const controller = play(producer);
    controller.finish();
    expect(
      allShownValues(),
      `${name}: after finish() buckets should show ${pictureOf(wasm.slots)}`
    ).toEqual(wasm.slots.map(expectedValues));
    controller.seekTime(0);
    expect(
      allShownValues(),
      `${name}: after finish() then seekTime(0) buckets should show the start ${pictureOf(c.start)}`
    ).toEqual(c.start.map(expectedValues));
    expect(litRoles(), `${name}: after seekTime(0) no bucket should be lit`).toEqual({});
  });
});

it('double insert 23: stop 2 highlights the second hash on line 3, with the pointer hidden and no probes counted', () => {
  const c = CASES[6];
  const name = `double ${pictureOf(c.start)} insert(23)`;
  const { wasm, producer } = runCase(c);
  expect(wasm.steps.slice(0, 2), `fixture check: wasm ${name} starts with both hashes`).toEqual([
    { kind: 'computeHash', key: 23, capacity: 11, index: 1 },
    { kind: 'computeSecondHash', key: 23, modulus: 7, step: 5 },
  ]);
  const controller = play(producer);
  const lines = controller.code.split('\n');
  controller.seekTime(controller.stepTimes[0]);
  expect(
    { line: controller.currentLine, text: lines[(controller.currentLine ?? 0) - 1]?.trim() },
    `${name}, stop 1 (computeHash): the highlighted line`
  ).toEqual({ line: 2, text: 'int start = key % ht->size;' });
  controller.seekTime(controller.stepTimes[1]);
  expect(
    { line: controller.currentLine, text: lines[(controller.currentLine ?? 0) - 1]?.trim() },
    `${name}, stop 2 (computeSecondHash): the highlighted line`
  ).toEqual({ line: 3, text: 'int step = 7 - (key % 7);' });
  expect(pointerProblem(null), `${name}, stop 2: the probe pointer should still be hidden`).toBe(
    ''
  );
  expect(wrapShown(), `${name}, stop 2: the wrap arc should be hidden`).toBe(false);
  expect(litRoles(), `${name}, stop 2: no bucket lit`).toEqual({});
  expect(
    controller.counterAt(controller.stepTimes[1]),
    `${name}, stop 2: probes counted so far`
  ).toBe(0);
});

it('quadratic insert 66: ends on "Table is full" with the 5 empty buckets still empty', () => {
  const c = CASES[1];
  const name = `quadratic ${pictureOf(c.start)} insert(66)`;
  const { hashTable, producer } = runCase(c);
  const controller = play(producer);
  controller.finish();
  const line = controller.currentLine ?? 0;
  expect(
    controller.code.split('\n')[line - 1]?.trim(),
    `${name}: after finish() the highlighted line ${line}`
  ).toBe('printf("Table is full\\n");');
  const empty = [2, 6, 7, 8, 10];
  expect(
    empty.map((i) => allShownValues()[i]),
    `${name}: after finish() buckets ${show(empty)} should still be drawn empty`
  ).toEqual(empty.map(() => []));
  expect(hashTable.snapshotState(), `${name}: the table is unchanged`).toEqual({
    strategy: 'quadratic',
    slots: Q_FULL,
  });
});

it.each([
  { when: 'back to back', start: Q_REVISIT_NEXT, del: 3, probes: [6, 7] },
  { when: 'nine probes apart', start: Q_REVISIT_LATER, del: 1, probes: [2, 11] },
])(
  'quadratic insert 66 reaches the DEL in $del twice, $when: line 10 (target = idx;) the first time, line 9 the second',
  ({ start, del: tomb, probes }) => {
    const name = `quadratic ${pictureOf(start)} insert(66)`;
    const hashTable = new GraphicalHashTable();
    hashTable.loadSlots(start, 'quadratic');
    const wasm = wasmRun(start, ins(66), 'quadratic');
    const visits = wasm.steps.flatMap((s, i) =>
      s.kind === 'probe' && s.index === tomb ? [{ stop: i, probeNumber: s.probeNumber }] : []
    );
    expect(
      visits.map((v) => v.probeNumber),
      `fixture check: wasm ${name} probes the DEL in ${tomb} on probes ${show(probes)}`
    ).toEqual(probes);
    expect(
      wasm.steps.at(-1),
      `fixture check: wasm ${name} places 66 in the DEL in ${tomb}`
    ).toEqual({ kind: 'place', key: 66, index: tomb, replacedTombstone: true });
    const controller = play(hashTable.insert(66));
    const lines = controller.code.split('\n');
    const highlighted = visits.map(({ stop }) => {
      controller.seekTime(controller.stepTimes[stop]);
      const line = controller.currentLine;
      return { line, text: lines[(line ?? 0) - 1]?.trim() };
    });
    expect(
      highlighted,
      `${name}: highlighted line at stops ${show(visits.map((v) => v.stop))} (probes ${show(probes)} of the DEL in ${tomb}). The first visit sets target, so the revisit fails target == -1 and stays on line 9`
    ).toEqual([
      { line: 10, text: 'target = idx;' },
      { line: 9, text: 'if (ht->state[idx] == DELETED && target == -1) {' },
    ]);
  }
);

describe('snapshotState and restoreState', () => {
  it('loadSlots(slots) and loadSlots(slots, "linear") snapshot as bare slots, as in v1', () => {
    const slots = table({ 1: K(12), 2: T });
    const linear = new GraphicalHashTable();
    linear.loadSlots(slots);
    expect(linear.snapshotState(), `loadSlots(${pictureOf(slots)}) then snapshotState()`).toEqual(
      slots
    );
    linear.loadSlots(slots, 'linear');
    expect(
      linear.snapshotState(),
      `loadSlots(${pictureOf(slots)}, 'linear') then snapshotState()`
    ).toEqual(slots);
  });

  it.each([
    { strategy: 'quadratic', slots: Q_DEL },
    { strategy: 'double', slots: D_DEL },
  ] as const)(
    'loadSlots(slots, "$strategy") snapshots as { strategy, slots } and draws the buckets',
    ({ strategy, slots }) => {
      const hashTable = new GraphicalHashTable();
      hashTable.loadSlots(slots, strategy);
      expect(
        hashTable.snapshotState(),
        `loadSlots(${pictureOf(slots)}, '${strategy}') then snapshotState()`
      ).toEqual({ strategy, slots });
      expect(
        allShownValues(),
        `loadSlots(${pictureOf(slots)}, '${strategy}'): buckets drawn`
      ).toEqual(slots.map(expectedValues));
    }
  );

  it('restoreState of each kind of state runs the next operation with that strategy', () => {
    const hashTable = new GraphicalHashTable();
    const states: [string, unknown, ProbingStrategy, HashSlot[]][] = [
      [
        'quadratic',
        { strategy: 'quadratic', slots: Q_COLLIDE } satisfies ProbingTableState,
        'quadratic',
        Q_COLLIDE,
      ],
      ['double', { strategy: 'double', slots: D_HOP } satisfies ProbingTableState, 'double', D_HOP],
      ['bare slots (linear)', D_HOP, 'linear', D_HOP],
    ];
    states.forEach(([what, state, strategy, slots]) => {
      hashTable.restoreState(state);
      expect(
        hashTable.snapshotState(),
        `restoreState(${what} ${pictureOf(slots)}) then snapshotState()`
      ).toEqual(state);
      const after = wasmRun(slots, ins(23), strategy);
      const producer = hashTable.insert(23);
      const want = strategy === 'linear' ? insertCodeSnippet : snippetFor('insert', strategy);
      expect(
        producer.code,
        `restoreState(${what} ${pictureOf(slots)}) then insert(23): the C should be the ${strategy} insert`
      ).toBe(want);
      expect(
        hashTable.snapshotState(),
        `restoreState(${what} ${pictureOf(slots)}) then insert(23): state should be the ${strategy} wasm result ${pictureOf(after.slots)}`
      ).toEqual(strategy === 'linear' ? after.slots : { strategy, slots: after.slots });
    });
  });
});
