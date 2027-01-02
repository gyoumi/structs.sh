// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { withFrameClock } from '@/test/hashTableVisualiser';
import { otherOrder } from '@/test/heapModel';
import type { Tone } from '@/test/heapRun';
import { boxText, setUpHeapEnvironment, show } from '@/test/heapScene';
import { type ShownStop, stopProblems, walkProblems } from '@/test/heapStops';
import { playPaused } from '@/test/heapTimeline';
import type { HeapOrder } from '../util/heapState';
import { stepFocus } from '../util/layout';
import GraphicalHeap from './GraphicalHeap';

// What pop and a switch of order show at each step: the line, the keys, their tones, the counts and the keys in focus.
// All of it is worked by hand from the C and section 26 of docs/structs-compiler.md, and none comes from
// test/heapModel.ts. Written for a max-heap; a min-heap's are the same with every key k as 99 - k.

setUpHeapEnvironment();

const TONES: Record<string, Tone | null> = {
  a: 'accent',
  c: 'compare',
  p: 'pointer',
  d: 'danger',
  '-': null,
};

/**
 * What the page shows once a step has played. `lit` has a letter of TONES for each key, `-` for a plain one, and
 * `focus` is the indices the step works on, or none for the whole heap.
 */
const at = (
  line: number,
  what: string,
  keys: number[],
  lit: string,
  comparisons: number,
  swaps: number,
  focus: number[]
) => ({ line, what, keys, lit, comparisons, swaps, focus });

type Shown = ReturnType<typeof at>;
type Case = { name: string; operation: 'pop' | 'rebuild'; start: number[]; shown: Shown[] };

const CASES: Case[] = [
  {
    name: 'the right child wins, then there is only a left one',
    operation: 'pop',
    start: [70, 50, 60, 10, 40, 30, 20],
    shown: [
      at(5, 'take 70', [70, 50, 60, 10, 40, 30, 20], 'd------', 0, 0, [0]),
      at(10, '20 to the root', [20, 50, 60, 10, 40, 30], '------', 0, 0, []),
      at(15, '60 beats 50', [20, 50, 60, 10, 40, 30], 'apc---', 1, 0, [0, 1, 2]),
      at(18, '60 beats 20', [20, 50, 60, 10, 40, 30], 'a-c---', 2, 0, [0, 2]),
      at(19, 'swap 20 and 60', [60, 50, 20, 10, 40, 30], 'c-a---', 2, 1, [0, 2]),
      at(18, '30, an only child, beats 20', [60, 50, 20, 10, 40, 30], '--a--c', 3, 1, [2, 5]),
      at(19, 'swap 20 and 30', [60, 50, 30, 10, 40, 20], '--c--a', 3, 2, [2, 5]),
      at(25, '20 has no children', [60, 50, 30, 10, 40, 20], '------', 3, 2, [5]),
    ],
  },
  {
    name: 'the left child wins, then the key stays above two smaller ones',
    operation: 'pop',
    start: [90, 80, 50, 20, 30, 45, 40],
    shown: [
      at(5, 'take 90', [90, 80, 50, 20, 30, 45, 40], 'd------', 0, 0, [0]),
      at(10, '40 to the root', [40, 80, 50, 20, 30, 45], '------', 0, 0, []),
      at(15, '80 beats 50', [40, 80, 50, 20, 30, 45], 'acp---', 1, 0, [0, 1, 2]),
      at(18, '80 beats 40', [40, 80, 50, 20, 30, 45], 'ac----', 2, 0, [0, 1]),
      at(19, 'swap 40 and 80', [80, 40, 50, 20, 30, 45], 'ca----', 2, 1, [0, 1]),
      at(15, '30 beats 20', [80, 40, 50, 20, 30, 45], '-a-pc-', 3, 1, [1, 3, 4]),
      at(18, '30 does not beat 40', [80, 40, 50, 20, 30, 45], '-a--c-', 4, 1, [1, 4]),
      at(25, '40 stays', [80, 40, 50, 20, 30, 45], '------', 4, 1, [1]),
    ],
  },
  {
    name: 'equal children, so the left one, then the key stays above an only child',
    operation: 'pop',
    start: [90, 50, 50, 10, 20],
    shown: [
      at(5, 'take 90', [90, 50, 50, 10, 20], 'd----', 0, 0, [0]),
      at(10, '20 to the root', [20, 50, 50, 10], '----', 0, 0, []),
      at(15, 'the right 50 does not beat the left', [20, 50, 50, 10], 'acp-', 1, 0, [0, 1, 2]),
      at(18, 'the left 50 beats 20', [20, 50, 50, 10], 'ac--', 2, 0, [0, 1]),
      at(19, 'swap 20 and 50', [50, 20, 50, 10], 'ca--', 2, 1, [0, 1]),
      at(18, '10, an only child, does not beat 20', [50, 20, 50, 10], '-a-c', 3, 1, [1, 3]),
      at(25, '20 stays', [50, 20, 50, 10], '----', 3, 1, [1]),
    ],
  },
  {
    name: 'two keys are left, so one child',
    operation: 'pop',
    start: [50, 40, 30],
    shown: [
      at(5, 'take 50', [50, 40, 30], 'd--', 0, 0, [0]),
      at(10, '30 to the root', [30, 40], '--', 0, 0, []),
      at(18, '40, an only child, beats 30', [30, 40], 'ac', 1, 0, [0, 1]),
      at(19, 'swap 30 and 40', [40, 30], 'ca', 1, 1, [0, 1]),
      at(25, '30 has no children', [40, 30], '--', 1, 1, [1]),
    ],
  },
  {
    name: 'two keys, so no comparison',
    operation: 'pop',
    start: [50, 30],
    shown: [
      at(5, 'take 50', [50, 30], 'd-', 0, 0, [0]),
      at(10, '30 to the root', [30], '-', 0, 0, []),
      at(25, '30 has no children', [30], '-', 0, 0, [0]),
    ],
  },
  {
    name: 'no keys, so it only starts',
    operation: 'rebuild',
    start: [],
    shown: [at(7, 'empty the heap', [], '', 0, 0, [])],
  },
  {
    name: 'one key, which ends it on the loop’s line',
    operation: 'rebuild',
    start: [42],
    shown: [
      at(7, 'empty the heap', [], '', 0, 0, []),
      at(10, 'put 42 back', [42], 'a', 0, 0, [0]),
      at(11, '42 is at the root', [42], '-', 0, 0, [0]),
    ],
  },
  {
    name: 'the last key reaches the root, which ends it on the loop’s line',
    operation: 'rebuild',
    start: [10, 20, 30],
    shown: [
      at(7, 'empty the heap', [], '', 0, 0, []),
      at(10, 'put 10 back', [10], 'a', 0, 0, [0]),
      at(11, '10 is at the root', [10], '-', 0, 0, [0]),
      at(10, 'put 20 back', [10, 20], '-a', 0, 0, [1]),
      at(13, '20 beats 10', [10, 20], 'ca', 1, 0, [0, 1]),
      at(14, 'swap 20 and 10', [20, 10], 'ac', 1, 1, [0, 1]),
      at(11, '20 is at the root', [20, 10], '--', 1, 1, [0]),
      at(10, 'put 30 back', [20, 10, 30], '--a', 1, 1, [2]),
      at(13, '30 beats 20', [20, 10, 30], 'c-a', 2, 1, [0, 2]),
      at(14, 'swap 30 and 20', [30, 10, 20], 'a-c', 2, 2, [0, 2]),
      at(11, '30 is at the root', [30, 10, 20], '---', 2, 2, [0]),
    ],
  },
  {
    name: 'the last key stays below its parent, which ends it on break',
    operation: 'rebuild',
    start: [20, 20],
    shown: [
      at(7, 'empty the heap', [], '', 0, 0, []),
      at(10, 'put 20 back', [20], 'a', 0, 0, [0]),
      at(11, '20 is at the root', [20], '-', 0, 0, [0]),
      at(10, 'put the other 20 back', [20, 20], '-a', 0, 0, [1]),
      at(13, '20 does not beat 20', [20, 20], 'ca', 1, 0, [0, 1]),
      at(17, '20 stays', [20, 20], '--', 1, 0, [1]),
    ],
  },
];

const flip = (key: number) => 99 - key;

const BOTH = CASES.flatMap((c) => [
  { ...c, order: 'max' as HeapOrder, inWords: '' },
  {
    ...c,
    order: 'min' as HeapOrder,
    inWords: ' (each key k in these words is 99 - k here, and beats means is smaller)',
    start: c.start.map(flip),
    shown: c.shown.map((s) => ({ ...s, keys: s.keys.map(flip) })),
  },
]);

const stopsOf = (shown: readonly Shown[]): ShownStop[] =>
  shown.map(({ line, what, keys, lit, comparisons, swaps }, index) => ({
    index,
    step: what,
    items: keys,
    tones: [...lit].map((letter) => TONES[letter]),
    line,
    counters: { comparisons, swaps },
  }));

const played = ({ order, operation, start }: (typeof BOTH)[number]) => {
  const heap = new GraphicalHeap();
  heap.loadState({ order: operation === 'rebuild' ? otherOrder(order) : order, items: start });
  return operation === 'pop' ? heap.pop() : heap.rebuild(order);
};

const callOf = ({ order, operation, start, name, inWords }: (typeof BOTH)[number]) =>
  `${operation === 'pop' ? `pop from the ${order}-heap` : `a switch to a ${order}-heap of`} ${show(start)}, where ${name}${inWords}`;

describe.each(BOTH)('$operation, $order, $start: $name', (c) => {
  it('has these steps, each with its line, counts and lit keys, moving to it forwards and back', () => {
    withFrameClock(() => {
      const controller = playPaused(played(c));
      const stops = stopsOf(c.shown);
      expect(
        controller.stepTimes.length,
        `${callOf(c)}: how many steps it has. Expected ${c.shown.map((s) => `line ${s.line} (${s.what})`).join(', ')}`
      ).toBe(stops.length);
      expect(
        stopProblems(controller, stops),
        `${callOf(c)}: seeking to each step in turn, first to last`
      ).toEqual([]);
      expect(
        stopProblems(controller, [...stops].reverse()),
        `${callOf(c)}: seeking to each step in turn, last to first`
      ).toEqual([]);
    });
  });

  it('lights the same keys in the tree and the bars with Next step and Previous step', () => {
    withFrameClock(() => {
      expect(
        walkProblems(playPaused(played(c)), c.start, stopsOf(c.shown)),
        `${callOf(c)}: Next step to the end, then Previous step to the start`
      ).toEqual([]);
    });
  });

  it('brings the keys each step works on into view', () => {
    const focuses = played(c)
      .allRunners.filter((info) => info.isTimestamped)
      .map((info) => boxText(info.focus));
    expect(
      focuses,
      `${callOf(c)}: what each step brings into view. Expected the boxes of the keys at ${c.shown.map((s) => `${s.focus.length ? show(s.focus) : 'every index'} (line ${s.line})`).join(', ')}`
    ).toEqual(c.shown.map((s) => boxText(stepFocus(s.keys.length, s.focus))));
  });
});
