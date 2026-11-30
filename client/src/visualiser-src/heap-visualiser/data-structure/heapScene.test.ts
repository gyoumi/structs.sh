// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { SVG, type Svg } from '@svgdotjs/svg.js';
import GraphicalBSTNode from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalBSTNode';
import GenericGraphicalTreeNode from '@/visualiser-src/common/GenericGraphicalTreeNode';
import { canvasTheme, setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import GraphicalSortsElement from '@/visualiser-src/sorting-visualiser/data-structure/GraphicalSortsElement';
import { textCy } from '@/visualiser-src/sorting-visualiser/util/constants';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { withFrameClock } from '@/test/hashTableVisualiser';
import {
  FIFTEEN,
  ONE,
  SEVEN,
  THEMES,
  all,
  domOf,
  isHidden,
  layeringProblems,
  markerOf,
  num,
  opacityOf,
  restingProblems,
  setUpHeapEnvironment,
  show,
} from '@/test/heapScene';
import { looksAt, restLook } from '@/test/heapTimeline';
import { drawHeap } from './heapScene';

/** data-structure/heapScene.ts against docs/heap.md step 2b: drawHeap's resting drawing. */

setUpHeapEnvironment();

const CASES = [
  { n: 0, keys: [] as number[] },
  { n: 1, keys: ONE },
  { n: 2, keys: [50, 30] },
  { n: 3, keys: [50, 30, 40] },
  { n: 7, keys: SEVEN },
  { n: 8, keys: [...SEVEN, 5] },
  { n: 15, keys: FIFTEEN },
];

/** The attributes that make two elements look alike, ignoring position, opacity and ids. */
const looks = (el: Element | null | undefined, names: string[]) =>
  Object.fromEntries(names.map((name) => [name, el?.getAttribute(name) ?? null]));
const CIRCLE = ['r', 'stroke-width', 'fill', 'stroke'];
const NODE_TEXT = ['font-size', 'font-family', 'text-anchor', 'dominant-baseline', 'fill'];
const LINE = ['stroke-width', 'stroke-linecap', 'stroke'];
const MARKER = ['markerWidth', 'markerHeight', 'markerUnits', 'fill', 'orient', 'refX', 'refY'];
const RECT = ['width', 'height', 'stroke-width', 'fill', 'stroke'];
const BAR_TEXT = [
  'font-size',
  'font-family',
  'text-anchor',
  'dominant-baseline',
  'fill',
  'stroke-width',
];

describe('drawHeap at rest', () => {
  it.each(CASES)(
    'drawHeap of $n keys draws them where the array says, fully visible',
    ({ keys }) => {
      const scene = drawHeap(keys);
      expect(
        restingProblems(scene, keys),
        `drawHeap(${show(keys)}), checked straight away with no timeline: problems`
      ).toEqual([]);
    }
  );

  it.each(CASES.filter((c) => c.n > 0))(
    'drawHeap of $n keys draws edges in one group behind every circle and label',
    ({ keys }) => {
      drawHeap(keys);
      expect(layeringProblems(), `drawHeap(${show(keys)}): layering problems`).toEqual([]);
    }
  );

  it.each(CASES.filter((c) => c.n > 0))(
    'drawHeap of $n keys returns linked GenericGraphicalTreeNodes and GraphicalSortsElements',
    ({ keys }) => {
      const scene = drawHeap(keys);
      scene.nodes.forEach((node, i) => {
        expect(
          node instanceof GenericGraphicalTreeNode,
          `drawHeap(${show(keys)}).nodes[${i}] should be a GenericGraphicalTreeNode (made by GraphicalBSTNode.from)`
        ).toBe(true);
      });
      scene.bars.forEach((bar, i) => {
        expect(
          bar instanceof GraphicalSortsElement,
          `drawHeap(${show(keys)}).bars[${i}] should be a GraphicalSortsElement`
        ).toBe(true);
      });
    }
  );

  it('slots 7..14 never show edges, even in a full heap', () => {
    const scene = drawHeap(FIFTEEN);
    scene.nodes.slice(7).forEach((node, k) => {
      const i = k + 7;
      [node.leftLineTarget, node.rightLineTarget].forEach((line, s) => {
        expect(
          isHidden(domOf(line)),
          `drawHeap(FIFTEEN): node ${i}'s ${s ? 'right' : 'left'} edge opacity ${opacityOf(domOf(line))}, want 0 (bottom level has no children)`
        ).toBe(true);
      });
    });
  });

  it('draws with no animation: nothing changes after a second of frames', () => {
    withFrameClock(() => {
      const scene = drawHeap(SEVEN);
      vi.advanceTimersByTime(1000);
      expect(
        restingProblems(scene, SEVEN),
        'drawHeap(SEVEN), then 1000 ms of animation frames: problems'
      ).toEqual([]);
    });
  });

  it('clears the canvas first', () => {
    const canvas = SVG(getCanvasTarget().canvas) as Svg;
    canvas.rect(10, 10).attr({ 'data-stray': '' });
    drawHeap(FIFTEEN);
    const scene = drawHeap([50, 30]);
    expect(all('[data-stray]').length, 'a rect drawn before drawHeap should be cleared').toBe(0);
    expect(
      { circles: all('circle').length, rects: all('rect').length },
      'drawHeap(FIFTEEN) then drawHeap([50, 30]): circles and rects left on the canvas'
    ).toEqual({ circles: 2, rects: 2 });
    expect(restingProblems(scene, [50, 30]), 'second drawHeap([50, 30]): problems').toEqual([]);
  });

  it('throws RangeError for more than 15 keys', () => {
    const sixteen = [...FIFTEEN, 1];
    expect(() => drawHeap(sixteen), `drawHeap of 16 keys: want RangeError`).toThrow(RangeError);
  });

  it.each([
    { what: '[50, <hole>, 30]', keys: Object.assign(new Array<number>(3), { 0: 50, 2: 30 }) },
    { what: '[<hole>, 30]', keys: Object.assign(new Array<number>(2), { 1: 30 }) },
    { what: 'new Array(3), all holes', keys: new Array<number>(3) },
  ])(
    'throws RangeError for the sparse array $what, leaving the earlier drawing',
    ({ what, keys }) => {
      const earlier = drawHeap(SEVEN);
      let outcome = 'no error';
      try {
        const scene = drawHeap(keys);
        outcome = `no error; it returned ${scene.nodes.length} nodes, ${scene.bars.length} bars, ${scene.indexLabels.length} index labels`;
      } catch (error) {
        outcome = error instanceof RangeError ? 'RangeError' : `${String(error)}`;
      }
      expect(
        outcome,
        `drawHeap(${what}): a hole is not a key, want RangeError rather than a scene missing a node or bar`
      ).toBe('RangeError');
      expect(
        restingProblems(earlier, SEVEN),
        `drawHeap(SEVEN), then drawHeap(${what}) throwing: it should throw before clearing or drawing, so the SEVEN drawing is untouched; problems`
      ).toEqual([]);
    }
  );
});

describe('drawHeap looks like BST and sorting', () => {
  it.each(THEMES)('in %s, nodes, edges and arrowheads match GraphicalBSTNode.from', (theme) => {
    setCanvasTheme(canvasThemes[theme]);
    const scene = drawHeap(SEVEN);
    const fresh = GraphicalBSTNode.from(SEVEN[1]);
    const node = scene.nodes[1];
    const label = `${theme}: drawHeap(SEVEN).nodes[1] (key ${SEVEN[1]}) vs a fresh GraphicalBSTNode.from(${SEVEN[1]})`;
    expect(looks(domOf(node.nodeTarget), CIRCLE), `${label}: circle`).toEqual(
      looks(domOf(fresh.nodeTarget), CIRCLE)
    );
    expect(looks(domOf(node.textTarget), NODE_TEXT), `${label}: label`).toEqual(
      looks(domOf(fresh.textTarget), NODE_TEXT)
    );
    expect(looks(domOf(node.leftLineTarget), LINE), `${label}: left edge`).toEqual(
      looks(domOf(fresh.leftLineTarget), LINE)
    );
    const marker = markerOf(domOf(node.leftLineTarget));
    const freshMarker = domOf(fresh.leftArrowTarget);
    expect(looks(marker, MARKER), `${label}: left edge's arrowhead marker`).toEqual(
      looks(freshMarker, MARKER)
    );
    expect(marker?.querySelector('path')?.getAttribute('d'), `${label}: arrowhead path`).toBe(
      freshMarker.querySelector('path')?.getAttribute('d')
    );
  });

  it.each(THEMES)('in %s, bars and value numbers match GraphicalSortsElement.from', (theme) => {
    setCanvasTheme(canvasThemes[theme]);
    const scene = drawHeap(SEVEN);
    const fresh = GraphicalSortsElement.from(SEVEN[2]);
    const label = `${theme}: drawHeap(SEVEN).bars[2] (key ${SEVEN[2]}) vs a fresh GraphicalSortsElement.from(${SEVEN[2]})`;
    expect(looks(domOf(scene.bars[2].boxTarget), RECT), `${label}: rect`).toEqual(
      looks(domOf(fresh.boxTarget), RECT)
    );
    expect(looks(domOf(scene.bars[2].numberTarget), BAR_TEXT), `${label}: value number`).toEqual(
      looks(domOf(fresh.numberTarget), BAR_TEXT)
    );
  });

  it.each(THEMES)('in %s, index labels use sorting text style under each number', (theme) => {
    setCanvasTheme(canvasThemes[theme]);
    const scene = drawHeap(SEVEN);
    const fresh = GraphicalSortsElement.from(1);
    scene.indexLabels.forEach((label, i) => {
      const el = domOf(label);
      expect(
        looks(el, BAR_TEXT),
        `${theme}: drawHeap(SEVEN).indexLabels[${i}] style vs a fresh GraphicalSortsElement's value number`
      ).toEqual(looks(domOf(fresh.numberTarget), BAR_TEXT));
      expect(
        num(el, 'y') >= textCy + 16,
        `${theme}: indexLabels[${i}] y ${num(el, 'y')} in the bars group should be under the value number (textCy ${textCy}) by at least one 16px line`
      ).toBe(true);
    });
  });

  it.each(THEMES)('in %s, every node and bar rests in the theme colours', (theme) => {
    setCanvasTheme(canvasThemes[theme]);
    const scene = drawHeap(SEVEN);
    SEVEN.forEach((key, i) => {
      expect(
        looksAt(scene, i),
        `${theme}: drawHeap(SEVEN) index ${i} (key ${key}): circle nodeFill/ink, label ink, bar and number ink`
      ).toEqual(restLook(canvasTheme));
    });
  });
});
