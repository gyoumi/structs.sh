import type { HeapEvent } from '@/visualiser-src/heap-visualiser/c/heapStep';
import type { HeapOrder } from '@/visualiser-src/heap-visualiser/util/heapState';
import { type HeapOp, ins, otherOrder, POP, REBUILD } from './heapModel';
import { FIFTEEN, SEVEN, show } from './heapScene';

const STEP_LETTER: Record<HeapEvent['kind'], string> = {
  append: 'A',
  compareParent: 'P',
  swap: 'S',
  settled: 'T',
  takeRoot: 'R',
  moveLastToRoot: 'M',
  compareChildren: 'C',
  compareChild: 'K',
  empty: 'E',
  heapFull: 'F',
  poppedLast: 'X',
  startRebuild: 'B',
  reinserted: 'I',
};

const isComparison = ({ kind }: HeapEvent) =>
  kind === 'compareParent' || kind === 'compareChildren' || kind === 'compareChild';

/** Whether the comparison at `index` found keys to swap, which they do straight after it. */
const swapsAfter = (steps: readonly HeapEvent[], index: number) =>
  steps[index + 1]?.kind === 'swap';

/**
 * The steps as STEP_LETTER tokens. P (with the parent) and K (with a child) have + or - for whether they swapped,
 * and C (of two children) has L or R for the better one.
 */
export const sigOf = (steps: readonly HeapEvent[]) =>
  steps
    .map((step, index) => {
      const swapMark = swapsAfter(steps, index) ? '+' : '-';
      const letter = STEP_LETTER[step.kind];
      if (step.kind === 'compareChildren') return `${letter}${step.best === step.left ? 'L' : 'R'}`;
      return isComparison(step) ? `${letter}${swapMark}` : letter;
    })
    .join(' ');

type HeapCase = {
  label: string;
  /** The order the heap has after the operation. A rebuild starts from the other order. */
  order: HeapOrder;
  start: number[];
  op: HeapOp;
  /** The steps (see sigOf), worked by hand from docs/heap.md 1a and docs/structs-compiler.md 26. */
  sig: string;
};
export type NamedCase = HeapCase & { fromOrder: HeapOrder; name: string };

const MAX5 = [90, 70, 80, 20, 60];
const MAX8 = [80, 70, 60, 50, 40, 30, 20, 10];
const MAX7 = MAX8.slice(0, 7).map((k) => k + 10);
const MAX3 = [50, 40, 30];
const TIE = [90, 50, 50, 10, 20];
/** 40 goes down to the left, where it stays above 20 and 30. */
const STAYS = [90, 80, 50, 20, 30, 45, 40];
const REBUILD5 = 'B A I A P+ S I A P- I A P+ S P+ S I A P+ S P- I';
const REBUILD7 = 'B A I A P+ S I A P- I A P+ S P+ S I A P+ S P- I A P+ S P- I A P+ S P- I';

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
  { label: 'two keys', order: 'max', start: [50, 30], op: POP, sig: 'R M T' },
  { label: 'opening 7 keys', order: 'max', start: SEVEN, op: POP, sig: 'R M CR K+ S K+ S T' },
  {
    label: 'two-child sift down',
    order: 'max',
    start: MAX7,
    op: POP,
    sig: 'R M CL K+ S CL K+ S T',
  },
  { label: 'left-child-only sift down', order: 'max', start: MAX3, op: POP, sig: 'R M K+ S T' },
  { label: 'tie picks left', order: 'max', start: TIE, op: POP, sig: 'R M CL K+ S K- T' },
  { label: 'stays above two', order: 'max', start: STAYS, op: POP, sig: 'R M CL K+ S CR K- T' },
  { label: '15 keys', order: 'max', start: FIFTEEN, op: POP, sig: 'R M CL K+ S CL K+ S CL K+ S T' },
  { label: 'level shrink', order: 'max', start: MAX8, op: POP, sig: 'R M CL K+ S CL K+ S T' },
  { label: '5 keys', order: 'min', start: MAX5, op: REBUILD, sig: REBUILD5 },
  { label: 'opening 7 keys', order: 'min', start: SEVEN, op: REBUILD, sig: REBUILD7 },
  { label: 'empty heap', order: 'min', start: [], op: REBUILD, sig: 'B' },
  { label: 'one key', order: 'min', start: [42], op: REBUILD, sig: 'B A I' },
];

const mirror = (c: HeapCase): HeapCase => ({
  ...c,
  order: otherOrder(c.order),
  start: c.start.map((k) => 99 - k),
  op: c.op.kind === 'insert' ? ins(99 - c.op.key) : c.op,
});

const nameOf = (c: HeapCase) =>
  c.op.kind === 'rebuild'
    ? `rebuild ${otherOrder(c.order)} → ${c.order} on ${show(c.start)} (${c.label})`
    : `${c.order}-heap ${c.op.kind === 'insert' ? `insert(${c.op.key})` : 'pop()'} on ${show(c.start)} (${c.label})`;

export const CASES: NamedCase[] = MAX_CASES.flatMap((c) => [c, mirror(c)]).map((c) => ({
  ...c,
  fromOrder: c.op.kind === 'rebuild' ? otherOrder(c.order) : c.order,
  name: nameOf(c),
}));

export const caseFor = (order: HeapOrder, kind: HeapOp['kind'], label: string): NamedCase => {
  const found = CASES.find((c) => c.order === order && c.op.kind === kind && c.label === label);
  if (!found) throw new Error(`test setup: no ${order} ${kind} case "${label}"`);
  return found;
};

const itemsAfter = (items: readonly number[], step: HeapEvent): number[] => {
  switch (step.kind) {
    case 'append':
      return [...items, step.key];
    case 'swap':
      return items.map((k, i) =>
        i === step.parent ? items[step.child] : i === step.child ? items[step.parent] : k
      );
    case 'moveLastToRoot':
      return [items[items.length - 1], ...items.slice(1, -1)];
    case 'poppedLast':
    case 'startRebuild':
      return [];
    default:
      return [...items];
  }
};

export type Tone = 'accent' | 'compare' | 'pointer' | 'danger';

const LINE_BY_STEP: Record<HeapOp['kind'], Partial<Record<HeapEvent['kind'], number>>> = {
  insert: { heapFull: 3, append: 6, compareParent: 9, swap: 10 },
  pop: {
    empty: 3,
    takeRoot: 5,
    poppedLast: 8,
    moveLastToRoot: 10,
    compareChildren: 15,
    compareChild: 18,
    swap: 19,
    settled: 25,
  },
  rebuild: { startRebuild: 7, append: 10, compareParent: 13, swap: 14 },
};

type LastComparison = 'none' | 'swapped' | 'stopped';

const SIFT_UP_END_LINE = {
  insert: { break: 13, whileCheck: 7 },
  rebuild: { break: 17, whileCheck: 11 },
};

const wantLine = (kind: HeapOp['kind'], step: HeapEvent, last: LastComparison) =>
  kind !== 'pop' && (step.kind === 'settled' || step.kind === 'reinserted')
    ? SIFT_UP_END_LINE[kind][last === 'stopped' ? 'break' : 'whileCheck']
    : (LINE_BY_STEP[kind][step.kind] ?? -1);

const tonesAfter = (step: HeapEvent, litBefore: ReadonlyMap<number, Tone>): Map<number, Tone> => {
  switch (step.kind) {
    case 'append':
      return new Map([[step.index, 'accent']]);
    case 'compareParent':
      return new Map<number, Tone>([
        [step.index, 'accent'],
        [step.parent, 'compare'],
      ]);
    case 'compareChildren':
      return new Map<number, Tone>([
        [step.index, 'accent'],
        [step.left, 'pointer'],
        [step.right, 'pointer'],
        [step.best, 'compare'],
      ]);
    case 'compareChild':
      return new Map<number, Tone>([
        [step.index, 'accent'],
        [step.child, 'compare'],
      ]);
    case 'swap':
      return new Map<number, Tone>([
        [step.parent, litBefore.get(step.child) ?? 'accent'],
        [step.child, litBefore.get(step.parent) ?? 'compare'],
      ]);
    case 'takeRoot':
      return new Map([[0, 'danger']]);
    default:
      return new Map();
  }
};

const indicesStepWorksOn = (step: HeapEvent): number[] => {
  switch (step.kind) {
    case 'append':
    case 'settled':
    case 'reinserted':
      return [step.index];
    case 'compareParent':
      return [step.index, step.parent];
    case 'compareChildren':
      return [step.index, step.left, step.right];
    case 'compareChild':
      return [step.index, step.child];
    case 'swap':
      return [step.parent, step.child];
    case 'takeRoot':
      return [0];
    default:
      return [];
  }
};

/** What the visualiser should show once a step has played, as docs/heap.md 2c and docs/structs-compiler.md 26 describe it. */
export type Stop = {
  index: number;
  step: HeapEvent;
  items: number[];
  /** One entry per index: its tone, or null at rest. */
  tones: (Tone | null)[];
  line: number;
  counters: { comparisons: number; swaps: number };
  stepFocusArgs: { count: number; indices: number[] };
};

/** What each of `steps` leaves on the page, replayed on `start` from what the steps say they do. */
export const stopsFor = (
  kind: HeapOp['kind'],
  start: readonly number[],
  steps: readonly HeapEvent[]
): Stop[] => {
  let items = [...start];
  let lit = new Map<number, Tone>();
  let last: LastComparison = 'none';
  const counters = { comparisons: 0, swaps: 0 };
  return steps.map((step, index) => {
    items = itemsAfter(items, step);
    lit = tonesAfter(step, lit);
    if (step.kind === 'append') last = 'none';
    if (isComparison(step)) {
      counters.comparisons += 1;
      last = swapsAfter(steps, index) ? 'swapped' : 'stopped';
    }
    if (step.kind === 'swap') counters.swaps += 1;
    const toneMap = lit;
    return {
      index,
      step,
      items: [...items],
      tones: items.map((_, i) => toneMap.get(i) ?? null),
      line: wantLine(kind, step, last),
      counters: { ...counters },
      stepFocusArgs: { count: items.length, indices: indicesStepWorksOn(step) },
    };
  });
};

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
