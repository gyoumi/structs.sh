// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  FIFTEEN,
  SEVEN,
  barBoxes,
  boxText,
  labelY,
  outsideProblems,
  round,
  setUpHeapEnvironment,
  show,
} from '@/test/heapScene';
import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { barsOffset, stepBounds } from '../util/layout';
import { drawHeap } from '../data-structure/heapScene';
import HeapAnimationProducer from './HeapAnimationProducer';

/**
 * animation-producer/HeapAnimationProducer.ts against docs/heap.md steps 2b and 2c: the bounds a
 * sequence publishes (allRunners[i].bounds) gather what every method called in that sequence
 * needs, so a step in 2c that appends or pops and then highlights or swaps, all before one
 * finishSequence(), still frames the bar entering or leaving. The next sequence starts afresh.
 */

setUpHeapEnvironment();

type Scene = ReturnType<typeof drawHeap>;
type Step = { what: string; run: (p: HeapAnimationProducer, s: Scene) => void };

const append = (key: number): Step => ({
  what: `appendKey(${key})`,
  run: (p, s) => p.appendKey(s, key),
});
const light = (index: number, tone: 'accent' | 'compare' | 'pointer' | 'danger' | null): Step => ({
  what: `highlightKey(${index}, ${tone === null ? 'null' : `'${tone}'`})`,
  run: (p, s) => p.highlightKey(s, index, tone),
});
const swap = (a: number, b: number): Step => ({
  what: `swapKeys(${a}, ${b})`,
  run: (p, s) => p.swapKeys(s, a, b),
});
const lastToRoot: Step = { what: 'moveLastToRoot', run: (p, s) => p.moveLastToRoot(s) };

/** Draws `start` and plays each group of steps as one sequence, ended by finishSequence(). */
const sequences = (start: number[], groups: Step[][]) => {
  const scene = drawHeap(start);
  const labelAt = labelY(scene);
  const producer = new HeapAnimationProducer();
  groups.forEach((group) => {
    group.forEach((step) => step.run(producer, scene));
    producer.finishSequence();
  });
  const story = (k: number) =>
    `drawHeap(${show(start)}), then ${groups
      .map((g, i) => `sequence ${i + 1} [${g.map((s) => s.what).join(', ')}]`)
      .join(', ')}: allRunners[${k}].bounds`;
  return { scene, producer, labelAt, story };
};

/** The bar and index label at `index` (holding `key`) at the group offsets for both counts. */
const barAtBothOffsets = (
  verb: 'entering' | 'leaving',
  index: number,
  key: number,
  counts: number[],
  y: number,
  only?: 'rect' | 'label'
) =>
  Object.fromEntries(
    counts.flatMap((count) => {
      const o = barsOffset(count);
      return Object.entries(barBoxes(index, key, o, y))
        .filter(
          ([name]) => !only || (only === 'rect' ? name.includes('rect') : name.startsWith('index'))
        )
        .map(([name, b]) => [`${verb} ${name} at barsOffset(${count}) ${show(o)}`, b]);
    })
  );

const named = <T extends { after: Step[] }>(cases: T[]) =>
  cases.map((c) => ({ ...c, rest: c.after.map((step) => step.what).join(', ') }));

const resting = (counts: number[]) =>
  Object.fromEntries(
    counts.filter((c) => c > 0).map((c) => [`stepBounds(${c})`, stepBounds(c) as DrawingBounds])
  );

describe('bounds gather every method in one sequence', () => {
  it.each(
    named([
      { start: [50], key: 30, after: [light(1, 'accent')] },
      { start: [50], key: 30, after: [light(1, 'accent'), light(0, 'compare')] },
      { start: SEVEN, key: 5, after: [light(7, 'accent'), light(3, 'compare')] },
      { start: [50, 30, 40], key: 60, after: [light(3, 'accent'), swap(3, 1)] },
      { start: FIFTEEN.slice(0, 14), key: 99, after: [light(14, 'accent'), light(6, 'compare')] },
    ])
  )(
    'appendKey($key) onto $start.length keys, then $rest in the same sequence',
    ({ start, key, after }) => {
      const { scene, producer, story } = sequences(start, [[append(key), ...after]]);
      const n = start.length;
      const bounds = producer.allRunners[0]?.bounds;
      const label = story(0);
      const parts = {
        ...resting([n, n + 1]),
        ...barAtBothOffsets('entering', n, key, n === 0 ? [1] : [n, n + 1], labelY(scene)),
      };
      expect(
        outsideProblems(label, bounds, parts),
        `${label} = ${boxText(bounds)} should still hold the old and new resting drawing and the entering bar and index label at both group offsets, as appendKey alone publishes; misses`
      ).toEqual([]);
    }
  );

  it.each(
    named([
      { start: [50, 30], after: [light(0, 'accent')] },
      { start: SEVEN, after: [light(0, 'accent')] },
      { start: SEVEN, after: [light(0, 'accent'), light(1, 'compare'), light(2, 'pointer')] },
      { start: FIFTEEN, after: [light(0, 'accent'), swap(0, 1)] },
    ])
  )('moveLastToRoot on $start.length keys, then $rest in the same sequence', ({ start, after }) => {
    const { producer, labelAt, story } = sequences(start, [[lastToRoot, ...after]]);
    const n = start.length;
    const bounds = producer.allRunners[0]?.bounds;
    const label = story(0);
    const parts = {
      ...resting([n, n - 1]),
      ...barAtBothOffsets('leaving', 0, start[0], [n, n - 1], labelAt, 'rect'),
      ...barAtBothOffsets('leaving', n - 1, start[n - 1], [n, n - 1], labelAt, 'label'),
    };
    expect(
      outsideProblems(label, bounds, parts),
      `${label} = ${boxText(bounds)} should still hold the old and new resting drawing, the leaving root bar and the leaving index label ${n - 1} at both group offsets, as moveLastToRoot alone publishes; misses`
    ).toEqual([]);
  });
});

describe('the next sequence starts afresh', () => {
  const fixed = (b: DrawingBounds | null | undefined) =>
    b ? { x: round(b.x), y: round(b.y), width: round(b.width), height: round(b.height) } : b;

  it.each([
    { start: [50], first: [append(30), light(1, 'accent')], second: [light(1, null)], count: 2 },
    { start: SEVEN, first: [append(5)], second: [light(7, 'accent')], count: 8 },
    { start: SEVEN, first: [lastToRoot, light(0, 'accent')], second: [light(0, null)], count: 6 },
    { start: SEVEN, first: [lastToRoot], second: [swap(0, 2)], count: 6 },
  ])(
    'a plain sequence after a count-changing one on $start.length keys publishes stepBounds($count)',
    ({ start, first, second, count }) => {
      const { producer, story } = sequences(start, [first, second]);
      const label = story(1);
      expect(
        fixed(producer.allRunners[1]?.bounds),
        `${label} should be only this step's resting drawing, stepBounds(${count}) = ${boxText(stepBounds(count))}, not the previous sequence's union carried over`
      ).toEqual(fixed(stepBounds(count)));
    }
  );
});
