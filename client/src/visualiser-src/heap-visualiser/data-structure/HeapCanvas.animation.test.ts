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
  placeOfKey,
  round,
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
    (acc, [a, b]) => acc.map((k, i) => (i === a ? acc[b] : i === b ? acc[a] : k)),
    [...keys]
  );

const FRACTIONS = [0.1, 0.25, 0.5, 0.75, 0.9];
/** VisualiserController starts each step's runners this many ms after the step begins. */
const LEAD = 25;

/**
 * Seeks `f` of the way through each step's runners, for every f in FRACTIONS, arriving once from the
 * step's start (forward) and once from its end (backward), and gathers `check(f)`'s problems.
 */
const sampleProblems = (
  controller: VisualiserController,
  durations: number[],
  check: (f: number) => string[]
) =>
  durations.flatMap((dur, step) => {
    const start = durations.slice(0, step).reduce((t, d) => t + d + LEAD, LEAD);
    return FRACTIONS.flatMap((f) =>
      (['forward', 'backward'] as const).flatMap((dir) => {
        controller.seekTime(dir === 'forward' ? start : start + dur);
        controller.seekTime(start + f * dur);
        return check(f).map((p) => `step ${step} at ${f} (${dir}, t=${start + f * dur}): ${p}`);
      })
    );
  });

/** [r, g, b] from a `#rrggbb` paint, or null for anything else. */
const rgbOf = (colour: string) => {
  const hex = /^#([0-9a-f]{6})$/.exec(colour)?.[1];
  return hex ? [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) : null;
};

/** WCAG 2.1 relative luminance of an sRGB colour. */
const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG 2.1 contrast ratio of two paints; NaN when either is unreadable. */
const contrast = (a: string, b: string) => {
  const [x, y] = [rgbOf(a), rgbOf(b)];
  if (!x || !y) return NaN;
  const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
};

/** Key's tree node and array cell where the text fill on the shape fill is below 4.5:1. */
const lowContrast = (key: number) => {
  const p = parts(key);
  return [
    { what: 'tree node', shape: p.circle, text: p.nodeText },
    { what: 'array cell', shape: p.rect, text: p.cellText },
  ].flatMap(({ what, shape, text }) => {
    const [bg, fg] = [paint(shape, 'fill'), paint(text, 'fill')];
    const ratio = contrast(bg, fg);
    return ratio >= 4.5
      ? []
      : [`key ${key} ${what}: text ${fg} on ${bg} has contrast ${round(ratio)}, want >= 4.5`];
  });
};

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
    expect(SEVEN.map(lookOfKey), 'seekTime(0): all keys resting').toEqual(SEVEN.map(resting));
  });

  it('runners last FADE_MS by default, or the duration given', () => {
    const view = drawHeap(SEVEN);
    const durations = highlightIndex(view, 0, 'accent').map((r) => r.duration());
    expect(
      durations,
      `highlightIndex(view, 0, 'accent') runner durations should all be FADE_MS ${layout.FADE_MS}`
    ).toEqual(Array(4).fill(layout.FADE_MS));
    const custom = highlightIndex(view, 0, 'accent', 120).map((r) => r.duration());
    expect(custom, "highlightIndex(view, 0, 'accent', 120) durations").toEqual(Array(4).fill(120));
  });

  it.each([-1, 7, 1.5])('highlightIndex(view of 7 keys, %s) throws RangeError', (index) => {
    const view = drawHeap(SEVEN);
    expect(
      () => highlightIndex(view, index, 'accent'),
      `highlightIndex(view of 7, ${index}, 'accent') should throw RangeError: index outside 0..6`
    ).toThrow(RangeError);
  });
});

describe('highlightIndex intermediate frames', () => {
  const [FADE, SWAP] = [layout.FADE_MS, layout.SWAP_MS];
  const EACH_TONE = THEMES.flatMap((theme) => TONES.map((tone) => ({ theme, tone })));
  const EACH_CHANGE = THEMES.flatMap((theme) =>
    TONES.flatMap((from) => TONES.filter((to) => to !== from).map((to) => ({ theme, from, to })))
  );

  it.each(EACH_CHANGE)(
    'in $theme, $from → $to keeps 4.5:1, and rewinding restores $from',
    ({ theme, from, to }) => {
      withFrameClock(() => {
        setCanvasTheme(canvasThemes[theme]);
        const view = drawHeap(SEVEN);
        const controller = playSteps([highlightIndex(view, 1, from), highlightIndex(view, 1, to)]);
        const label = `${theme}: highlightIndex(view of 7, 1, '${from}') then (…, 1, '${to}')`;
        expect(
          sampleProblems(controller, [FADE, FADE], () => lowContrast(SEVEN[1])),
          `${label}: low-contrast frames`
        ).toEqual([]);
        controller.seekTime(controller.duration);
        controller.stepBackwards();
        expect(
          lookOfKey(SEVEN[1]),
          `${label}, end then stepBackwards(): key ${SEVEN[1]} back to '${from}'`
        ).toEqual(lit(canvasTheme[from], canvasTheme.onAccent));
        controller.seekTime(0);
        expect(lookOfKey(SEVEN[1]), `${label}, then seekTime(0): resting`).toEqual(resting());
      });
    }
  );

  it.each(EACH_TONE)(
    'in $theme, null → $tone → swap → null keeps 4.5:1, and rewinding restores every step',
    ({ theme, tone }) => {
      withFrameClock(() => {
        setCanvasTheme(canvasThemes[theme]);
        const view = drawHeap(SEVEN);
        const [moved, other] = [SEVEN[1], SEVEN[3]];
        const controller = playSteps([
          highlightIndex(view, 1, tone),
          swapIndices(view, 1, 3),
          highlightIndex(view, 3, null),
        ]);
        const label = `${theme}: highlightIndex(view of 7, 1, '${tone}'), swapIndices(1, 3), highlightIndex(3, null)`;
        expect(
          sampleProblems(controller, [FADE, SWAP, FADE], () => [moved, other].flatMap(lowContrast)),
          `${label}: low-contrast frames`
        ).toEqual([]);
        const looks = () => ({ [moved]: lookOfKey(moved), [other]: lookOfKey(other) });
        const [on, rest] = [lit(canvasTheme[tone], canvasTheme.onAccent), resting()];
        const stages = [rest, on, on, rest].map((look) => ({ [moved]: look, [other]: rest }));
        controller.seekTime(controller.duration);
        expect(looks(), `${label} at the end: keys ${moved} and ${other}`).toEqual(stages[3]);
        [2, 1, 0].forEach((k) => {
          controller.stepBackwards();
          expect(looks(), `${label}, stepBackwards() to after ${k} steps`).toEqual(stages[k]);
        });
        controller.seekTime(controller.duration);
        controller.seekTime(0);
        expect(looks(), `${label}, end then seekTime(0)`).toEqual(stages[0]);
      });
    }
  );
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

  it.each([
    { n: 7, keys: SEVEN, a: 0, b: 1 },
    { n: 15, keys: FIFTEEN, a: 2, b: 6 },
    { n: 15, keys: FIFTEEN, a: 3, b: 7 },
    { n: 9, keys: FIFTEEN.slice(0, 9), a: 3, b: 8 },
    { n: 15, keys: FIFTEEN, a: 0, b: 14 },
  ])(
    'mid-swap $a ↔ $b of $n: nodes move in front (parent-child: clear of every node); cells take two clear upper lanes',
    ({ n, keys, a, b }) => {
      const [S, R, ARC] = [layout.CELL_SIZE, layout.NODE_RADIUS, 30];
      const view = drawHeap(keys);
      const controller = playSteps([swapIndices(view, a, b)]);
      const [lo, hi] = [keys[a], keys[b]];
      const [from, to] = [layout.treeNodeCenter(a), layout.treeNodeCenter(b)];
      const [dx, dy, side] = [to.x - from.x, to.y - from.y, to.x < from.x ? -1 : 1];
      const [nx, ny] = [-dy / Math.hypot(dx, dy), dx / Math.hypot(dx, dy)];
      const parentChild = Math.floor((b - 1) / 2) === a;
      const curve = b >= 7 && parentChild ? 'Bezier' : 'TREE_SWAP_ARC 30';
      const ease = (u: number) => u * u * (3 - 2 * u);
      /** docs/heap.md: where the item starting at `a` (or `b`) sits `f` through, at t = smoothstep(f). */
      const want = (fromA: boolean, f: number) => {
        const [p, q, t, sign] = [fromA ? from : to, fromA ? to : from, ease(f), fromA ? 1 : -1];
        const k = fromA
          ? { x: from.x + side * 64, y: from.y - 84 }
          : { x: from.x - side * 36, y: from.y - 36 };
        const bend = (u: 'x' | 'y') => (1 - t) ** 2 * p[u] + 2 * (1 - t) * t * k[u] + t ** 2 * q[u];
        if (curve === 'Bezier') return { x: round(bend('x')), y: round(bend('y')) };
        const [s, arc] = [sign * t, sign * ARC * Math.sin(Math.PI * t)];
        return { x: round(p.x + dx * s + nx * arc), y: round(p.y + dy * s + ny * arc) };
      };
      const [rowY, deepBottom] = [layout.arrayTopY(n), layout.treeNodeCenter(n - 1).y + R];
      /** The cell lifts into its lane over f 0..0.25 at fromX, glides to toX, lands over 0.75..1. */
      const wantCell = (fromA: boolean, f: number) => {
        const [x0, x1] = (fromA ? [a, b] : [b, a]).map((i) => layout.arrayCellPos(i, n).x);
        const lane = fromA ? -44 : -88;
        if (f <= 0.25) return { x: round(x0), y: round(rowY + lane * ease(4 * f)) };
        if (f >= 0.75) return { x: round(x1), y: round(rowY + lane * (1 - ease(4 * f - 3))) };
        return { x: round(x0 + (x1 - x0) * ease(2 * f - 0.5)), y: round(rowY + lane) };
      };
      const near = (p: number, q: number) => Math.abs(p - q) < 0.02;
      const check = (f: number) => {
        const at = { [lo]: placeOfKey(lo), [hi]: placeOfKey(hi) };
        const problems = [lo, hi].flatMap((key) => {
          const { circle, nodeText, rect, cellText } = at[key];
          const [w, c] = [want(key === lo, f), wantCell(key === lo, f)];
          return [
            near(rect.x, c.x) && near(rect.y, c.y)
              ? ''
              : `key ${key} rect at ${show(rect)}, want ${show(c)}`,
            near(circle.cx, w.x) && near(circle.cy, w.y)
              ? ''
              : `key ${key} circle at ${show(circle)}, want ${curve} point ${show(w)}`,
            near(nodeText.x, circle.cx) && near(nodeText.y, circle.cy)
              ? ''
              : `key ${key} node text at ${show(nodeText)}, want circle centre ${show(circle)}`,
            near(cellText.x, rect.x + S / 2) && near(cellText.y, rect.y + S / 2)
              ? ''
              : `key ${key} cell text at ${show(cellText)}, want centre of rect ${show(rect)}`,
          ];
        });
        const [c1, c2] = [at[lo].circle, at[hi].circle];
        const gap = Math.hypot(c1.cx - c2.cx, c1.cy - c2.cy);
        if (!(gap > 2 * R))
          problems.push(`circles ${lo} and ${hi} ${round(gap)} apart, want > ${2 * R}`);
        keys.forEach((k, i) => {
          const s = placeOfKey(k).circle;
          [lo, hi].forEach((key) => {
            const d = Math.hypot(at[key].circle.cx - s.cx, at[key].circle.cy - s.cy);
            if (parentChild && i !== a && i !== b && !(d > 2 * R))
              problems.push(
                `circle ${key} ${round(d)} from still node ${k} @${i}, want > ${2 * R}`
              );
          });
        });
        const order = all('[data-heap-node]').map((g) => Number(g.getAttribute('data-heap-key')));
        const still = order.flatMap((k, i) => (k === lo || k === hi ? [] : [i]));
        if (!(Math.min(order.indexOf(lo), order.indexOf(hi)) > Math.max(...still)))
          problems.push(`[data-heap-node] order ${show(order)}: ${lo} and ${hi} should be last`);
        const [up1, up2, gliding] = [at[lo].rect.y, at[hi].rect.y, [0.25, 0.5, 0.75].includes(f)];
        if (gliding && !(up1 + S < rowY))
          problems.push(`key ${lo} rect y ${up1}: want inner upper lane, above row y ${rowY - S}`);
        if (gliding && !(up2 + S < up1))
          problems.push(`key ${hi} rect y ${up2}: want outer upper lane, above y ${up1 - S}`);
        const labelTop = layout.arrayIndexLabelPos(0, n).y - layout.INDEX_FONT_SIZE / 2;
        const band = `below tree bottom ${deepBottom}, above index labels at ${labelTop - S}`;
        [up1, up2].forEach((y, k) => {
          if (!(y > deepBottom && y + S < labelTop))
            problems.push(`key ${[lo, hi][k]} rect y ${y}: want ${band}`);
        });
        const rects = keys.map((key) => ({ key, ...placeOfKey(key).rect }));
        rects.forEach((p) =>
          rects.forEach((q) => {
            const pair = q.key !== p.key && (p.key === lo || (p.key === hi && q.key !== lo));
            if (pair && Math.abs(p.x - q.x) < S && Math.abs(p.y - q.y) < S)
              problems.push(`rect ${p.key} at ${show(p)} overlaps rect ${q.key} at ${show(q)}`);
          })
        );
        return problems.filter(Boolean);
      };
      expect(
        sampleProblems(controller, [layout.SWAP_MS], check),
        `swapIndices(view of ${show(keys)}, ${a}, ${b}) mid-swap: problems per sampled frame`
      ).toEqual([]);
    }
  );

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
});
