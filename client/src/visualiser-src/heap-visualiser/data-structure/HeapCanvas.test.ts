// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { canvasTheme, setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { canvasElement } from '@/test/hashTableVisualiser';
import {
  FIFTEEN,
  ONE,
  SEVEN,
  THEMES,
  all,
  arrangementProblems,
  num,
  paint,
  parts,
  round,
  setUpHeapCanvasEnvironment,
  show,
} from '@/test/heapVisualiser';
import * as layout from '../util/layout';
import { drawHeap, stepBounds, stepFocus, swapIndices } from './HeapCanvas';

/**
 * data-structure/HeapCanvas.ts against docs/heap.md step 2b: re-exports, the static drawing, its
 * theme tokens and swapIndices' arguments. highlightIndex and swapIndices' motion are in
 * HeapCanvas.animation.test.ts.
 */

setUpHeapCanvasEnvironment();

const LAYERS = ['data-heap-edges', 'data-heap-nodes', 'data-heap-array'];

describe('HeapCanvas re-exports', () => {
  it('stepBounds and stepFocus are the ones from util/layout', () => {
    expect(
      stepBounds,
      'HeapCanvas.stepBounds should be the same function as layout.stepBounds'
    ).toBe(layout.stepBounds);
    expect(stepFocus, 'HeapCanvas.stepFocus should be the same function as layout.stepFocus').toBe(
      layout.stepFocus
    );
  });
});

describe('drawHeap static drawing', () => {
  it.each([
    { n: 0, keys: [] as number[] },
    { n: 1, keys: ONE },
    { n: 7, keys: SEVEN },
    { n: 15, keys: FIFTEEN },
  ])('drawHeap of $n keys draws $n nodes, cells and index labels', ({ n, keys }) => {
    const view = drawHeap(keys);
    const label = `drawHeap(${show(keys)})`;
    expect(view.slotCount, `${label}.slotCount should be ${n}`).toBe(n);
    expect(
      view.items.map((item) => item.key),
      `${label}.items keys should be the input keys in array order`
    ).toEqual(keys);
    const counts = {
      edges: all('[data-heap-edge]').length,
      nodes: all('[data-heap-node]').length,
      cells: all('[data-heap-cell]').length,
      indices: all('[data-heap-index]').length,
    };
    expect(counts, `${label}: element counts (one edge per non-root node)`).toEqual({
      edges: Math.max(n - 1, 0),
      nodes: n,
      cells: n,
      indices: n,
    });
  });

  it.each([
    { n: 1, keys: ONE },
    { n: 7, keys: SEVEN },
    { n: 15, keys: FIFTEEN },
  ])('drawHeap of $n keys layers edges, then nodes, then the array', ({ keys }) => {
    drawHeap(keys);
    const label = `drawHeap(${show(keys)})`;
    const order = all(LAYERS.map((a) => `[${a}]`).join(', ')).map((el) =>
      LAYERS.find((a) => el.hasAttribute(a))
    );
    expect(
      order,
      `${label}: layer groups in document order, back to front (one of each, edges behind nodes behind array)`
    ).toEqual(LAYERS);
    const [edges, nodes, array] = LAYERS.map((a) => canvasElement().querySelector(`[${a}]`));
    const indices = array?.querySelector('[data-heap-indices]') ?? null;
    const cells = array?.querySelector('[data-heap-cells]') ?? null;
    expect(
      { indices: !!indices, cells: !!cells },
      `${label}: [data-heap-array] holds [data-heap-indices] and [data-heap-cells]`
    ).toEqual({ indices: true, cells: true });
    [
      { item: 'data-heap-edge', group: 'data-heap-edges', parent: edges },
      { item: 'data-heap-node', group: 'data-heap-nodes', parent: nodes },
      { item: 'data-heap-index', group: 'data-heap-indices', parent: indices },
      { item: 'data-heap-cell', group: 'data-heap-cells', parent: cells },
    ].forEach(({ item, group, parent }) =>
      expect(
        all(`[${item}]`).every((e) => parent?.contains(e)),
        `${label}: every [${item}] should sit inside [${group}]`
      ).toBe(true)
    );
  });

  it.each([
    { n: 1, keys: ONE },
    { n: 7, keys: SEVEN },
    { n: 15, keys: FIFTEEN },
  ])('drawHeap of $n keys shows each key once in the tree and once in the array', ({ n, keys }) => {
    drawHeap(keys);
    keys.forEach((key, i) => {
      const label = `drawHeap(${show(keys)}) key ${key} (index ${i})`;
      const node = canvasElement().querySelector(`[data-heap-node][data-heap-key="${key}"]`);
      const cell = canvasElement().querySelector(`[data-heap-cell][data-heap-key="${key}"]`);
      expect(
        node?.querySelector('[data-heap-node-value]')?.textContent,
        `${label}: [data-heap-node-value] text should be "${key}"`
      ).toBe(String(key));
      expect(
        node?.querySelectorAll('text').length,
        `${label}: <text> count in the tree node (no index label on tree nodes)`
      ).toBe(1);
      expect(
        cell?.querySelector('[data-heap-cell-value]')?.textContent,
        `${label}: [data-heap-cell-value] text should be "${key}"`
      ).toBe(String(key));
    });
    expect(
      arrangementProblems(keys, n),
      `drawHeap(${show(keys)}): keys drawn away from treeNodeCenter / arrayCellPos / arrayCellCenter of their index`
    ).toEqual([]);
  });

  it.each([
    { n: 1, keys: ONE },
    { n: 7, keys: SEVEN },
    { n: 15, keys: FIFTEEN },
  ])(
    'drawHeap of $n keys puts edges, index labels and cells where the layout says',
    ({ n, keys }) => {
      drawHeap(keys);
      const label = `drawHeap(${show(keys)})`;
      keys.slice(1).forEach((_, k) => {
        const i = k + 1;
        const line = canvasElement().querySelector(`[data-heap-edge="${i}"]`);
        const want = layout.treeEdgeCoords(i);
        expect(
          ['x1', 'y1', 'x2', 'y2'].map((a) => round(num(line, a))),
          `${label}: [data-heap-edge="${i}"] x1,y1,x2,y2 vs treeEdgeCoords(${i}) ${show(want)}`
        ).toEqual([want.x1, want.y1, want.x2, want.y2].map(round));
      });
      const deepestBottom = Math.max(...keys.map((k) => num(parts(k).circle, 'cy'))) + 26;
      keys.forEach((key, i) => {
        const text = canvasElement().querySelector(`[data-heap-index="${i}"]`);
        const { rect } = parts(key);
        const at = { x: round(num(text, 'x')), y: round(num(text, 'y')) };
        const want = layout.arrayIndexLabelPos(i, n);
        expect(text?.textContent, `${label}: [data-heap-index="${i}"] text should be "${i}"`).toBe(
          String(i)
        );
        expect(
          at,
          `${label}: [data-heap-index="${i}"] x/y vs arrayIndexLabelPos(${i}, ${n})`
        ).toEqual({
          x: round(want.x),
          y: round(want.y),
        });
        expect(
          at.y,
          `${label}: index label ${i} y should be below cell ${i} bottom (rect y ${num(rect, 'y')} + 38)`
        ).toBeGreaterThan(num(rect, 'y') + 38);
        expect(
          num(rect, 'y'),
          `${label}: cell ${i} top y should be below the deepest node bottom ${deepestBottom}`
        ).toBeGreaterThan(deepestBottom);
      });
    }
  );

  it('drawing again replaces the previous drawing', () => {
    drawHeap(FIFTEEN);
    drawHeap(SEVEN);
    expect(
      all('[data-heap-node]').map((e) => Number(e.getAttribute('data-heap-key'))),
      `drawHeap(FIFTEEN) then drawHeap(SEVEN): node keys should be only ${show(SEVEN)}`
    ).toEqual(SEVEN);
    expect(
      all('[data-heap-edges]').length,
      'drawHeap(FIFTEEN) then drawHeap(SEVEN): [data-heap-edges] layer count'
    ).toBe(1);
    drawHeap([]);
    expect(
      all('[data-heap-node], [data-heap-cell], [data-heap-edge], [data-heap-index]').length,
      'drawHeap(SEVEN) then drawHeap([]): heap nodes, cells, edges and index labels left'
    ).toBe(0);
  });

  it.each([
    { name: '16 keys', items: Array.from({ length: 16 }, (_, i) => i) },
    { name: 'new Array(3)', items: new Array<number>(3) },
    { name: '[1, <hole>, 3]', items: Object.assign([] as number[], { 0: 1, 2: 3 }) },
  ])('drawHeap($name) throws RangeError', ({ name, items }) => {
    expect(
      () => drawHeap(items),
      `drawHeap(${name}) should throw RangeError (over HEAP_CAPACITY 15 or sparse)`
    ).toThrow(RangeError);
  });
});

describe('swapIndices arguments', () => {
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

describe('drawHeap theme tokens', () => {
  it.each(THEMES)('in %s uses only that theme ink, nodeFill and fontFamily', (name) => {
    setCanvasTheme(canvasThemes[name]);
    drawHeap(FIFTEEN);
    const other = canvasThemes[name === 'light' ? 'dark' : 'light'];
    const allowed = [canvasTheme.ink, canvasTheme.nodeFill, 'none'].map((c) => c.toLowerCase());
    const used = all('*').flatMap((el) =>
      (['fill', 'stroke'] as const)
        .map((prop) => paint(el, prop))
        .filter((value) => value !== '<none>')
        .map((value) => ({ tag: el.tagName, value }))
    );
    const strays = used.filter(({ value }) => !allowed.includes(value));
    expect(
      strays,
      `${name}: drawHeap(FIFTEEN) fill/stroke colours outside ink/nodeFill ${show(allowed)}`
    ).toEqual([]);
    const markup = canvasElement().outerHTML.toLowerCase();
    [other.ink, other.nodeFill].forEach((leak) =>
      expect(
        markup.includes(String(leak).toLowerCase()),
        `${name}: drawHeap(FIFTEEN) markup contains the other theme's colour ${leak}`
      ).toBe(false)
    );
    const fonts = all('text').map(
      (t) => t.getAttribute('font-family') ?? t.getAttribute('style') ?? '<none>'
    );
    expect(
      fonts.filter((f) => !f.includes(String(canvasTheme.fontFamily))),
      `${name}: <text> font-family values not using canvasTheme.fontFamily ${canvasTheme.fontFamily}`
    ).toEqual([]);
  });
});
