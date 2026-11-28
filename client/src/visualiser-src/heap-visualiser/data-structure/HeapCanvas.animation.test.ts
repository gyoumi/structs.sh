// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { Runner } from '@svgdotjs/svg.js';
import AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import { canvasTheme, setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { withFrameClock } from '@/test/hashTableVisualiser';
import {
  FIFTEEN,
  SEVEN,
  THEMES,
  all,
  arrangementProblems,
  num,
  paint,
  parts,
  placeOfIndex,
  placeOfKey,
  setUpHeapCanvasEnvironment,
  show,
} from '@/test/heapVisualiser';
import * as layout from '../util/layout';
import {
  drawHeap,
  highlightIndex,
  swapIndices,
  type HeapHighlightTone,
  type HeapView,
} from './HeapCanvas';

/** data-structure/HeapCanvas.ts against docs/heap.md step 2b: highlightIndex and swapIndices. */

setUpHeapCanvasEnvironment();

const TONES: HeapHighlightTone[] = ['accent', 'compare', 'pointer', 'danger'];

/** Shape fill and stroke and text fill of key's tree node and array cell. */
const lookOfKey = (key: number) => {
  const p = parts(key);
  return {
    node: { fill: paint(p.circle, 'fill'), stroke: paint(p.circle, 'stroke') },
    nodeText: paint(p.nodeText, 'fill'),
    cell: { fill: paint(p.rect, 'fill'), stroke: paint(p.rect, 'stroke') },
    cellText: paint(p.cellText, 'fill'),
  };
};

const lit = (shape: string, text: string) => ({
  node: { fill: shape.toLowerCase(), stroke: shape.toLowerCase() },
  nodeText: text.toLowerCase(),
  cell: { fill: shape.toLowerCase(), stroke: shape.toLowerCase() },
  cellText: text.toLowerCase(),
});

const resting = () => {
  const ink = canvasTheme.ink.toLowerCase();
  const fill = canvasTheme.nodeFill.toLowerCase();
  return { node: { fill, stroke: ink }, nodeText: ink, cell: { fill, stroke: ink }, cellText: ink };
};

class Steps extends AnimationProducer {}

/** A paused controller at time 0 playing `steps`, each a group of runners played together. */
const playSteps = (steps: Runner[][]) => {
  const producer = new Steps();
  steps.forEach((runners) => {
    runners.forEach((runner) => producer.addSequenceAnimation(runner));
    producer.finishSequence();
  });
  const controller = new VisualiserController();
  controller.constructTimeline(producer, () => {});
  controller.pause();
  controller.seekTime(0);
  return controller;
};

/** `keys` with the entries at each pair of indices swapped, in order. */
const afterSwaps = (keys: readonly number[], swaps: [number, number][]) =>
  swaps.reduce(
    (acc, [a, b]) => {
      const next = [...acc];
      [next[a], next[b]] = [next[b], next[a]];
      return next;
    },
    [...keys]
  );

/** How far `now` is from `from` toward `to` on each axis that changes; the axes that don't change must equal `from`. */
const progress = (from: Record<string, number>, to: Record<string, number>, now: typeof from) =>
  Object.keys(from).flatMap((axis) =>
    from[axis] === to[axis]
      ? now[axis] === from[axis]
        ? []
        : [NaN]
      : [(now[axis] - from[axis]) / (to[axis] - from[axis])]
  );

describe('highlightIndex', () => {
  it.each(THEMES.flatMap((theme) => TONES.map((tone) => ({ theme, tone }))))(
    'in $theme, tone $tone lights tree node and array cell 1 together',
    ({ theme, tone }) => {
      setCanvasTheme(canvasThemes[theme]);
      const view = drawHeap(SEVEN);
      const runners = highlightIndex(view, 1, tone);
      expect(runners.length, `highlightIndex(view of 7, 1, '${tone}') runner count`).toBe(4);
      const controller = playSteps([runners]);
      controller.seekTime(controller.duration);
      const label = `${theme}: highlightIndex(view of ${show(SEVEN)}, 1, '${tone}') at the end`;
      expect(
        lookOfKey(SEVEN[1]),
        `${label}: key ${SEVEN[1]} at index 1 shapes canvasTheme.${tone}, texts onAccent`
      ).toEqual(lit(canvasTheme[tone], canvasTheme.onAccent));
      SEVEN.forEach((key, i) => {
        if (i !== 1)
          expect(lookOfKey(key), `${label}: key ${key} at index ${i} stays resting`).toEqual(
            resting()
          );
      });
    }
  );

  it('tone null puts the resting nodeFill and ink back', () => {
    const view = drawHeap(SEVEN);
    const controller = playSteps([
      highlightIndex(view, 2, 'danger'),
      highlightIndex(view, 2, null),
    ]);
    controller.seekTime(controller.stepTimes[0]);
    expect(
      lookOfKey(SEVEN[2]),
      `after highlightIndex(view of 7, 2, 'danger'): key ${SEVEN[2]} shapes danger, texts onAccent`
    ).toEqual(lit(canvasTheme.danger, canvasTheme.onAccent));
    controller.seekTime(controller.duration);
    expect(
      lookOfKey(SEVEN[2]),
      `then highlightIndex(view, 2, null): key ${SEVEN[2]} back to nodeFill fill, ink stroke and text`
    ).toEqual(resting());
  });

  it('a parent and child can be lit in different tones at once, and rewinding undoes it', () => {
    const view = drawHeap(SEVEN);
    const controller = playSteps([
      [...highlightIndex(view, 0, 'compare'), ...highlightIndex(view, 1, 'pointer')],
    ]);
    controller.seekTime(controller.duration);
    expect(
      lookOfKey(SEVEN[0]),
      `one step lighting index 0 'compare' and 1 'pointer': parent key ${SEVEN[0]}`
    ).toEqual(lit(canvasTheme.compare, canvasTheme.onAccent));
    expect(
      lookOfKey(SEVEN[1]),
      `one step lighting index 0 'compare' and 1 'pointer': child key ${SEVEN[1]}`
    ).toEqual(lit(canvasTheme.pointer, canvasTheme.onAccent));
    controller.seekTime(0);
    SEVEN.forEach((key, i) =>
      expect(lookOfKey(key), `seekTime(0): key ${key} at index ${i} back to resting`).toEqual(
        resting()
      )
    );
  });

  it('runners last FADE_MS by default, or the duration given', () => {
    const view = drawHeap(SEVEN);
    const durations = highlightIndex(view, 0, 'accent').map((r) => r.duration());
    expect(
      durations,
      `highlightIndex(view, 0, 'accent') runner durations should all be FADE_MS ${layout.FADE_MS}`
    ).toEqual(Array(4).fill(layout.FADE_MS));
    const custom = highlightIndex(view, 0, 'accent', 120).map((r) => r.duration());
    expect(custom, "highlightIndex(view, 0, 'accent', 120) runner durations").toEqual(
      Array(4).fill(120)
    );
  });

  it.each([-1, 7, 1.5])('highlightIndex(view of 7 keys, %s) throws RangeError', (index) => {
    const view = drawHeap(SEVEN);
    expect(
      () => highlightIndex(view, index, 'accent'),
      `highlightIndex(view of 7, ${index}, 'accent') should throw RangeError: index outside 0..6`
    ).toThrow(RangeError);
  });
});

describe('swapIndices', () => {
  it('swaps view.items and returns 8 runners lasting SWAP_MS (or the duration given)', () => {
    const view: HeapView = drawHeap(SEVEN);
    const [a, b] = [view.items[1], view.items[3]];
    const runners = swapIndices(view, 1, 3);
    expect(runners.length, 'swapIndices(view of 7, 1, 3) runner count').toBe(8);
    expect(view.items[1], 'after swapIndices(view, 1, 3): view.items[1] is the old item 3').toBe(b);
    expect(view.items[3], 'after swapIndices(view, 1, 3): view.items[3] is the old item 1').toBe(a);
    expect(
      runners.map((r) => r.duration()),
      `swapIndices(view, 1, 3) runner durations should all be SWAP_MS ${layout.SWAP_MS}`
    ).toEqual(Array(8).fill(layout.SWAP_MS));
    expect(
      swapIndices(view, 0, 2, 200).map((r) => r.duration()),
      'swapIndices(view, 0, 2, 200) runner durations'
    ).toEqual(Array(8).fill(200));
  });

  it('mid-swap, both tree nodes and both array cells are partway along at the same time', () => {
    const view = drawHeap(SEVEN);
    const [ka, kb] = [SEVEN[0], SEVEN[1]];
    const controller = playSteps([swapIndices(view, 0, 1)]);
    controller.seekTime(controller.duration / 2);
    const label = `swapIndices(view of ${show(SEVEN)}, 0, 1) at t=${controller.duration / 2} of ${controller.duration}`;
    [
      { key: ka, from: placeOfIndex(0, 7), to: placeOfIndex(1, 7) },
      { key: kb, from: placeOfIndex(1, 7), to: placeOfIndex(0, 7) },
    ].forEach(({ key, from, to }) => {
      const now = placeOfKey(key);
      (['circle', 'nodeText', 'rect', 'cellText'] as const).forEach((part) => {
        const t = progress(from[part], to[part], now[part]);
        const what = `${label}: key ${key} ${part} at ${show(now[part])}, from ${show(from[part])} to ${show(to[part])}, progress per axis ${show(t)}`;
        expect(t.length, `${what} should change`).toBeGreaterThan(0);
        expect(
          t.every((v) => v > 0 && v < 1),
          `${what} should be strictly between`
        ).toBe(true);
        expect(Math.max(...t) - Math.min(...t), `${what} should stay on the line`).toBeLessThan(
          0.02
        );
      });
    });
    expect(
      progress(placeOfIndex(0, 7).circle, placeOfIndex(1, 7).circle, placeOfKey(ka).circle)[0],
      `${label}: tree node and array cell of key ${ka} move together (circle progress vs rect progress)`
    ).toBeCloseTo(
      progress(placeOfIndex(0, 7).rect, placeOfIndex(1, 7).rect, placeOfKey(ka).rect)[0],
      1
    );
  });

  it('at the end the two keys have traded places in both views; index labels stay put', () => {
    const view = drawHeap(FIFTEEN);
    const labels = () =>
      all('[data-heap-index]').map((t) => [t.textContent, num(t, 'x'), num(t, 'y')]);
    const before = labels();
    const controller = playSteps([swapIndices(view, 3, 7)]);
    controller.seekTime(controller.duration);
    const swapped = afterSwaps(FIFTEEN, [[3, 7]]);
    expect(
      arrangementProblems(swapped, 15),
      'swapIndices(view of 15, 3, 7) at the end: keys away from their new index'
    ).toEqual([]);
    expect(
      view.items.map((i) => i.key),
      'view.items keys after swapIndices(view of 15, 3, 7)'
    ).toEqual(swapped);
    expect(
      labels(),
      '[data-heap-index] text, x, y after swapIndices(3, 7) should not move'
    ).toEqual(before);
  });

  it('seekTime(0) and stepBackwards() put both views back exactly', () => {
    withFrameClock(() => {
      const view = drawHeap(SEVEN);
      const controller = playSteps([swapIndices(view, 2, 5)]);
      const swapped = afterSwaps(SEVEN, [[2, 5]]);
      controller.seekTime(controller.duration);
      expect(
        arrangementProblems(swapped, 7),
        'swapIndices(view of 7, 2, 5) at the end: keys away from their new index'
      ).toEqual([]);
      controller.seekTime(0);
      expect(
        arrangementProblems(SEVEN, 7),
        'swapIndices(2, 5) then seekTime(0): keys away from their original index'
      ).toEqual([]);
      controller.seekTime(controller.duration);
      controller.stepBackwards();
      expect(controller.time, 'stepBackwards() from the end of one swap step: time').toBe(0);
      expect(
        arrangementProblems(SEVEN, 7),
        'swapIndices(2, 5), seek to the end, then stepBackwards(): keys away from their original index'
      ).toEqual([]);
    });
  });

  it('a chain 7 → 3 → 1 → 0 lifts key 30 to the root, and steps back one swap at a time', () => {
    withFrameClock(() => {
      const view = drawHeap(FIFTEEN);
      const swaps: [number, number][] = [
        [7, 3],
        [3, 1],
        [1, 0],
      ];
      const controller = playSteps(swaps.map(([a, b]) => swapIndices(view, a, b)));
      const states = [0, 1, 2, 3].map((k) => afterSwaps(FIFTEEN, swaps.slice(0, k)));
      expect(states[3][0], 'hand check: key 30 from index 7 ends at the root').toBe(30);
      expect(
        view.items.map((i) => i.key),
        'view.items keys after the 3 swaps'
      ).toEqual(states[3]);
      controller.seekTime(controller.duration);
      expect(
        arrangementProblems(states[3], 15),
        'chain 7→3→1→0 at the end: keys away from their index'
      ).toEqual([]);
      [2, 1, 0].forEach((k) => {
        controller.stepBackwards();
        expect(
          arrangementProblems(states[k], 15),
          `chain 7→3→1→0, stepBackwards() to after ${k} swaps: keys away from their index`
        ).toEqual([]);
      });
      expect(controller.time, 'chain: three stepBackwards() from the end reach time 0').toBe(0);
      controller.seekTime(controller.duration);
      controller.seekTime(0);
      expect(
        arrangementProblems(states[0], 15),
        'chain 7→3→1→0, end then seekTime(0): keys away from their original index'
      ).toEqual([]);
    });
  });

  it('swapIndices(view, i, i) returns no runners and changes nothing', () => {
    const view = drawHeap(SEVEN);
    const items = [...view.items];
    expect(swapIndices(view, 4, 4), 'swapIndices(view of 7, 4, 4) should return []').toEqual([]);
    expect(view.items, 'view.items after swapIndices(view, 4, 4) should be unchanged').toEqual(
      items
    );
    expect(
      arrangementProblems(SEVEN, 7),
      'after swapIndices(view, 4, 4): keys away from their original index'
    ).toEqual([]);
  });

  it.each([
    { a: -1, b: 0 },
    { a: 0, b: 7 },
    { a: 1.5, b: 2 },
    { a: 3, b: 3.5 },
  ])('swapIndices(view of 7 keys, $a, $b) throws RangeError', ({ a, b }) => {
    const view = drawHeap(SEVEN);
    expect(
      () => swapIndices(view, a, b),
      `swapIndices(view of 7, ${a}, ${b}) should throw RangeError: index outside 0..6`
    ).toThrow(RangeError);
  });
});
