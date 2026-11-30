import { beforeAll } from 'vitest';
import {
  loadChallenges,
  runHeapStepLog,
  type HeapOp,
  type HeapOrder,
  type HeapRunResult,
  type HeapStep,
} from '@/Services/challenges/challenges';
import { HEAP_CAPACITY } from '@/visualiser-src/heap-visualiser/util/heapState';
import { FIFTEEN, SEVEN, setUpHeapEnvironment, show } from './heapScene';
import { setUpParityEnvironment } from './sortingParity';

/**
 * The engine side of the heap step player tests (docs/heap.md step 2c): the real challenges.wasm,
 * the operations the tests run, and what docs/heap.md says each step should show once it has
 * played (the array, which keys are lit and in which tone, the C line, the counts and the focus).
 */

/** Serves and loads the real challenges.wasm (`pnpm run challenges`), then 2b's heap canvas setup. */
export const setUpHeapWasmEnvironment = () => {
  setUpParityEnvironment();
  beforeAll(async () => {
    await loadChallenges();
  });
  setUpHeapEnvironment();
};

/** The engine's answer for `op` on `items` in a heap of `order` (for a rebuild, the order it ends in). */
export const wasmHeapRun = (
  order: HeapOrder,
  items: readonly number[],
  op: HeapOp
): HeapRunResult => runHeapStepLog({ order, capacity: HEAP_CAPACITY, items: [...items], op });

/** Inserts `keys` in order into an empty heap of `order` through the engine. */
export const wasmHeapLoad = (order: HeapOrder, keys: readonly number[]): number[] =>
  keys.reduce<number[]>(
    (items, key) => wasmHeapRun(order, items, { kind: 'insert', key }).items,
    []
  );

export const ins = (key: number): HeapOp => ({ kind: 'insert', key });
export const POP: HeapOp = { kind: 'pop' };
export const REBUILD: HeapOp = { kind: 'rebuild' };
export const other = (order: HeapOrder): HeapOrder => (order === 'max' ? 'min' : 'max');

/** One letter per engine step: A append, P± compareParent, S swap, T settled, R takeRoot, M moveLastToRoot, C1±/C2± compareChildren with one or two children, E empty, F heapFull, X poppedLast, B startRebuild, I reinserted, D rebuilt. */
const token = (step: HeapStep): string => {
  if (step.kind === 'compareParent') return step.swap ? 'P+' : 'P-';
  if (step.kind === 'compareChildren')
    return `C${step.right === null ? 1 : 2}${step.swap ? '+' : '-'}`;
  const letters: Record<string, string> = {
    append: 'A',
    swap: 'S',
    settled: 'T',
    takeRoot: 'R',
    moveLastToRoot: 'M',
    empty: 'E',
    heapFull: 'F',
    poppedLast: 'X',
    startRebuild: 'B',
    reinserted: 'I',
    rebuilt: 'D',
  };
  return letters[step.kind];
};
export const sigOf = (steps: readonly HeapStep[]) => steps.map(token).join(' ');

export type HeapCase = {
  label: string;
  /** The order the heap has after the operation. A rebuild starts from the other order. */
  order: HeapOrder;
  start: number[];
  op: HeapOp;
  /** The engine's steps, worked by hand from docs/heap.md 1a and checked against the wasm. */
  sig: string;
};
export type NamedCase = HeapCase & { fromOrder: HeapOrder; name: string };

const MAX5 = [90, 70, 80, 20, 60];
const MAX8 = [80, 70, 60, 50, 40, 30, 20, 10];
const MAX7 = MAX8.slice(0, 7).map((k) => k + 10);
const MAX3 = [50, 40, 30];
const TIE = [90, 50, 50, 10, 20];
const REBUILD5 = 'B A I A P+ S I A P- I A P+ S P+ S I A P+ S P- I D';
const REBUILD7 = 'B A I A P+ S I A P- I A P+ S P+ S I A P+ S P- I A P+ S P- I A P+ S P- I D';

/** Max-heap cases, with rebuilds going max → min. SEVEN is the 7-key opening heap's shape. */
const MAX_CASES: HeapCase[] = [
  { label: 'into an empty heap', order: 'max', start: [], op: ins(42), sig: 'A T' },
  { label: 'settles at once', order: 'max', start: MAX5, op: ins(10), sig: 'A P- T' },
  { label: 'sifts part way', order: 'max', start: MAX5, op: ins(85), sig: 'A P+ S P- T' },
  { label: 'sifts to the root', order: 'max', start: MAX5, op: ins(95), sig: 'A P+ S P+ S T' },
  { label: 'equal to its parent', order: 'max', start: MAX5, op: ins(80), sig: 'A P- T' },
  { label: 'opening 7 keys', order: 'max', start: SEVEN, op: ins(65), sig: 'A P+ S P+ S P- T' },
  { label: 'full heap', order: 'max', start: FIFTEEN, op: ins(1), sig: 'F' },
  { label: 'empty heap', order: 'max', start: [], op: POP, sig: 'E' },
  { label: 'one key', order: 'max', start: [42], op: POP, sig: 'R X' },
  { label: 'opening 7 keys', order: 'max', start: SEVEN, op: POP, sig: 'R M C2+ S C1+ S T' },
  { label: 'two-child sift down', order: 'max', start: MAX7, op: POP, sig: 'R M C2+ S C2+ S T' },
  { label: 'left-child-only sift down', order: 'max', start: MAX3, op: POP, sig: 'R M C1+ S T' },
  { label: 'tie picks left', order: 'max', start: TIE, op: POP, sig: 'R M C2+ S C1- T' },
  { label: '15 keys', order: 'max', start: FIFTEEN, op: POP, sig: 'R M C2+ S C2+ S C2+ S T' },
  { label: 'level shrink', order: 'max', start: MAX8, op: POP, sig: 'R M C2+ S C2+ S T' },
  { label: '5 keys', order: 'min', start: MAX5, op: REBUILD, sig: REBUILD5 },
  { label: 'opening 7 keys', order: 'min', start: SEVEN, op: REBUILD, sig: REBUILD7 },
  { label: 'empty heap', order: 'min', start: [], op: REBUILD, sig: 'B D' },
  { label: 'one key', order: 'min', start: [42], op: REBUILD, sig: 'B A I D' },
];

/** The same case in the other order: key k becomes 99 - k, so every comparison and step mirrors. */
const mirror = (c: HeapCase): HeapCase => ({
  ...c,
  order: other(c.order),
  start: c.start.map((k) => 99 - k),
  op: c.op.kind === 'insert' ? ins(99 - c.op.key) : c.op,
});

export const nameOf = (c: HeapCase) =>
  c.op.kind === 'rebuild'
    ? `rebuild ${other(c.order)} → ${c.order} on ${show(c.start)} (${c.label})`
    : `${c.order}-heap ${c.op.kind === 'insert' ? `insert(${c.op.key})` : 'pop()'} on ${show(c.start)} (${c.label})`;

export const CASES: NamedCase[] = MAX_CASES.flatMap((c) => [c, mirror(c)]).map((c) => ({
  ...c,
  fromOrder: c.op.kind === 'rebuild' ? other(c.order) : c.order,
  name: nameOf(c),
}));

export const caseFor = (order: HeapOrder, kind: HeapOp['kind'], label: string): NamedCase => {
  const found = CASES.find((c) => c.order === order && c.op.kind === kind && c.label === label);
  if (!found) throw new Error(`test setup: no ${order} ${kind} case "${label}"`);
  return found;
};

/** The array once `step` has played on `items`. */
export const itemsAfter = (items: readonly number[], step: HeapStep): number[] => {
  switch (step.kind) {
    case 'append':
      return [...items, step.key];
    case 'swap':
      return items.map((k, i) =>
        i === step.parent ? items[step.child] : i === step.child ? items[step.parent] : k
      );
    case 'moveLastToRoot':
      return [items[step.from], ...items.slice(1, step.from)];
    case 'poppedLast':
    case 'startRebuild':
      return [];
    default:
      return [...items];
  }
};

export type Tone = 'accent' | 'compare' | 'pointer' | 'danger';

/** The 1-indexed C line docs/heap.md 2c gives each step, apart from the sift-up stops below. */
const LINE: Record<HeapOp['kind'], Partial<Record<HeapStep['kind'], number>>> = {
  insert: { heapFull: 3, append: 6, compareParent: 9, swap: 10 },
  pop: {
    empty: 3,
    takeRoot: 5,
    poppedLast: 8,
    moveLastToRoot: 10,
    compareChildren: 18,
    swap: 19,
    settled: 25,
  },
  rebuild: { startRebuild: 7, append: 10, compareParent: 13, swap: 14, rebuilt: 21 },
};

/** Where a sift-up stops: `break;` after a compare that didn't swap, else the loop's closing `}`. */
const SIFT_STOP = { insert: { brk: 13, end: 16 }, rebuild: { brk: 17, end: 20 } };

const wantLine = (kind: HeapOp['kind'], step: HeapStep, lastSwap: boolean | null) =>
  kind !== 'pop' && (step.kind === 'settled' || step.kind === 'reinserted')
    ? SIFT_STOP[kind][lastSwap === false ? 'brk' : 'end']
    : (LINE[kind][step.kind] ?? -1);

/**
 * The keys docs/heap.md 2c lights at the end of `step`, by index. `lit` is what was lit before it.
 * A swap keeps the two swapped keys in the tones they had; every other key goes back to rest.
 */
const tonesAfter = (step: HeapStep, lit: ReadonlyMap<number, Tone>): Map<number, Tone> => {
  switch (step.kind) {
    case 'append':
      return new Map([[step.index, 'accent']]);
    case 'compareParent':
      return new Map<number, Tone>([
        [step.index, 'accent'],
        [step.parent, 'compare'],
      ]);
    case 'compareChildren': {
      const tones = new Map<number, Tone>([
        [step.index, 'accent'],
        [step.best, 'compare'],
      ]);
      if (step.right !== null)
        tones.set(step.best === step.left ? step.right : step.left, 'pointer');
      return tones;
    }
    case 'swap':
      return new Map<number, Tone>([
        [step.parent, lit.get(step.child) ?? 'accent'],
        [step.child, lit.get(step.parent) ?? 'compare'],
      ]);
    case 'takeRoot':
      return new Map([[0, 'danger']]);
    default:
      return new Map();
  }
};

/** The indices a step works on, for its focus. None means the whole heap. */
const focusIndices = (step: HeapStep): number[] => {
  switch (step.kind) {
    case 'append':
    case 'settled':
    case 'reinserted':
      return [step.index];
    case 'compareParent':
      return [step.index, step.parent];
    case 'compareChildren':
      return step.right === null ? [step.index, step.left] : [step.index, step.left, step.right];
    case 'swap':
      return [step.parent, step.child];
    case 'takeRoot':
      return [0];
    default:
      return [];
  }
};

/** What the visualiser should show once a step has played. */
export type Stop = {
  index: number;
  step: HeapStep;
  items: number[];
  /** One entry per index: its tone, or null at rest. */
  tones: (Tone | null)[];
  line: number;
  counters: { comparisons: number; swaps: number };
  /** The arguments docs/heap.md 2c gives stepFocus for this step. */
  focus: { count: number; indices: number[] };
};

/** Each step's stop for `kind` played from `start`, as docs/heap.md 2c describes it. */
export const stopsFor = (
  kind: HeapOp['kind'],
  start: readonly number[],
  steps: readonly HeapStep[]
): Stop[] => {
  let items = [...start];
  let lit = new Map<number, Tone>();
  let lastSwap: boolean | null = null;
  const counters = { comparisons: 0, swaps: 0 };
  return steps.map((step, index) => {
    items = itemsAfter(items, step);
    lit = tonesAfter(step, lit);
    if (step.kind === 'append') lastSwap = null;
    if (step.kind === 'compareParent' || step.kind === 'compareChildren') {
      counters.comparisons += 1;
      lastSwap = step.swap;
    }
    if (step.kind === 'swap') counters.swaps += 1;
    const toneMap = lit;
    return {
      index,
      step,
      items: [...items],
      tones: items.map((_, i) => toneMap.get(i) ?? null),
      line: wantLine(kind, step, lastSwap),
      counters: { ...counters },
      focus: { count: items.length, indices: focusIndices(step) },
    };
  });
};

/** Steps that draw nothing, so they hold for 400 ms on their code line. */
export const HOLD_STEPS: ReadonlyArray<HeapStep['kind']> = ['heapFull', 'empty', 'rebuilt'];

/** What is wrong with `keys` as `n` distinct integers from 0 to 99. */
export const keyProblems = (keys: unknown, n: number) => {
  const list = Array.isArray(keys) ? (keys as unknown[]) : [];
  return [
    Array.isArray(keys) ? '' : `not an array: ${show(keys)}`,
    list.length === n ? '' : `length ${list.length}, want ${n}`,
    new Set(list).size === list.length ? '' : 'keys repeat',
    list.every((k) => Number.isInteger(k) && (k as number) >= 0 && (k as number) <= 99)
      ? ''
      : 'a key is not an integer from 0 to 99',
  ].filter(Boolean);
};
