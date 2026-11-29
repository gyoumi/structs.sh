import { afterEach, beforeAll, beforeEach } from 'vitest';
import {
  loadChallenges,
  runHeapStepLog,
  type HeapOp,
  type HeapOrder,
  type HeapRunResult,
} from '@/Services/challenges/challenges';
import { canvasTheme, setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { HEAP_CAPACITY } from '@/visualiser-src/heap-visualiser/util/heapState';
import * as layout from '@/visualiser-src/heap-visualiser/util/layout';
import { canvasElement, isShown, resetCanvases } from './hashTableVisualiser';
import { setUpParityEnvironment } from './sortingParity';

/**
 * Shared helpers for the heap visualiser tests. They read the drawing only through the
 * `data-heap-*` attributes docs/heap.md step 2b names. The step 2b helpers find items by
 * `data-heap-key`, so their fixture keys are distinct; the `shown*` readers below read every visible
 * element directly, so they also work for heaps holding equal keys.
 */

export const show = (value: unknown) => JSON.stringify(value);
export const ONE = [42];
export const SEVEN = [70, 50, 60, 10, 40, 30, 20];
export const FIFTEEN = [99, 90, 80, 70, 60, 50, 40, 30, 20, 10, 9, 8, 7, 6, 5];
export const THEMES = ['light', 'dark'] as const;

const lightThemeForEachTest = () => {
  beforeEach(() => {
    setCanvasTheme(canvasThemes.light);
    resetCanvases();
  });
  afterEach(() => setCanvasTheme());
};

/** Fresh canvases in the light theme before each test; the default theme back after it. */
export const setUpHeapCanvasEnvironment = () => {
  setUpParityEnvironment();
  lightThemeForEachTest();
};

/** As setUpHeapCanvasEnvironment, and loads the real challenges.wasm (`pnpm run challenges`) first. */
export const setUpHeapWasmEnvironment = () => {
  setUpParityEnvironment();
  beforeAll(async () => {
    await loadChallenges();
  });
  lightThemeForEachTest();
};

export const all = (selector: string) => Array.from(canvasElement().querySelectorAll(selector));
export const num = (el: Element | null | undefined, name: string) =>
  el?.hasAttribute(name) ? Number(el.getAttribute(name)) : NaN;
export const round = (v: number) => Math.round(v * 100) / 100;

/** A fill or stroke as lowercase text, from the style attribute first, then the attribute. */
export const paint = (el: Element | null | undefined, prop: 'fill' | 'stroke') => {
  if (!el) return '<missing element>';
  const style = (el.getAttribute('style') ?? '').match(
    new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`)
  );
  return (style?.[1] ?? el.getAttribute(prop) ?? '<none>').trim().toLowerCase();
};

export const parts = (key: number) => {
  const node = canvasElement().querySelector(`[data-heap-node][data-heap-key="${key}"]`);
  const cell = canvasElement().querySelector(`[data-heap-cell][data-heap-key="${key}"]`);
  return {
    circle: node?.querySelector('circle'),
    nodeText: node?.querySelector('[data-heap-node-value]'),
    rect: cell?.querySelector('rect'),
    cellText: cell?.querySelector('[data-heap-cell-value]'),
  };
};

/** Where key's tree node and array cell are drawn: circle cx/cy, text x/y, rect x/y, text x/y. */
export const placeOfKey = (key: number) => {
  const p = parts(key);
  return {
    circle: { cx: round(num(p.circle, 'cx')), cy: round(num(p.circle, 'cy')) },
    nodeText: { x: round(num(p.nodeText, 'x')), y: round(num(p.nodeText, 'y')) },
    rect: { x: round(num(p.rect, 'x')), y: round(num(p.rect, 'y')) },
    cellText: { x: round(num(p.cellText, 'x')), y: round(num(p.cellText, 'y')) },
  };
};

/** Where the spec puts the tree node and array cell for index `i` of `n` keys. */
export const placeOfIndex = (i: number, n: number) => {
  const c = layout.treeNodeCenter(i);
  const cell = layout.arrayCellPos(i, n);
  const mid = layout.arrayCellCenter(i, n);
  return {
    circle: { cx: round(c.x), cy: round(c.y) },
    nodeText: { x: round(c.x), y: round(c.y) },
    rect: { x: round(cell.x), y: round(cell.y) },
    cellText: { x: round(mid.x), y: round(mid.y) },
  };
};

/** Each key not drawn at its index of `n`: where it is drawn and where the layout puts that index. */
export const arrangementProblems = (keys: readonly number[], n: number) =>
  keys.flatMap((key, i) => {
    const drawn = placeOfKey(key);
    const want = placeOfIndex(i, n);
    return show(drawn) === show(want)
      ? []
      : [`key ${key} at index ${i} of ${n}: drawn at ${show(drawn)}, want ${show(want)}`];
  });

/** Whether `el` and its ancestors up to the canvas have opacity >= 0.5, no `display: none` and no `visibility: hidden`. */
export { isShown };

/** The visible elements matching `selector` whose `part` (or the element itself) is visible too. */
const shownParts = (selector: string, part?: string) =>
  all(selector).flatMap((el) => {
    const target = part ? el.querySelector(part) : el;
    return target && isShown(target) ? [{ el, target }] : [];
  });

/** Every visible tree node: its `data-heap-key` and circle centre. */
export const shownNodes = () =>
  shownParts('[data-heap-node]', 'circle').map(({ el, target }) => ({
    key: num(el, 'data-heap-key'),
    cx: round(num(target, 'cx')),
    cy: round(num(target, 'cy')),
  }));

/** Every visible array cell: its `data-heap-key` and rect top-left. */
export const shownCells = () =>
  shownParts('[data-heap-cell]', 'rect').map(({ el, target }) => ({
    key: num(el, 'data-heap-key'),
    x: round(num(target, 'x')),
    y: round(num(target, 'y')),
  }));

/** Every visible tree edge: its `data-heap-edge` index and end points. */
export const shownEdges = () =>
  shownParts('[data-heap-edge]').map(({ el }) => ({
    index: num(el, 'data-heap-edge'),
    x1: round(num(el, 'x1')),
    y1: round(num(el, 'y1')),
    x2: round(num(el, 'x2')),
    y2: round(num(el, 'y2')),
  }));

/** Every visible index label under the array: its `data-heap-index`, text and position. */
export const shownIndexLabels = () =>
  shownParts('[data-heap-index]').map(({ el }) => ({
    index: num(el, 'data-heap-index'),
    text: (el.textContent ?? '').trim(),
    x: round(num(el, 'x')),
    y: round(num(el, 'y')),
  }));

const asSortedRows = (rows: readonly unknown[]) => rows.map((row) => show(row)).sort();

/**
 * Where the visible drawing differs from `keys` resting in array order: the exact multiset of
 * `{key, cx, cy}` nodes and `{key, x, y}` cells at `keys.length` slots, the `max(n - 1, 0)` edges
 * at `treeEdgeCoords`, and the `n` index labels under the cells.
 */
export const shownArrangementProblems = (keys: readonly number[]) => {
  const n = keys.length;
  const want = {
    nodes: keys.map((key, i) => {
      const c = layout.treeNodeCenter(i);
      return { key, cx: round(c.x), cy: round(c.y) };
    }),
    cells: keys.map((key, i) => {
      const p = layout.arrayCellPos(i, n);
      return { key, x: round(p.x), y: round(p.y) };
    }),
    edges: keys.slice(1).map((_, k) => {
      const e = layout.treeEdgeCoords(k + 1);
      return { index: k + 1, x1: round(e.x1), y1: round(e.y1), x2: round(e.x2), y2: round(e.y2) };
    }),
    labels: keys.map((_, i) => {
      const p = layout.arrayIndexLabelPos(i, n);
      return { index: i, text: String(i), x: round(p.x), y: round(p.y) };
    }),
  };
  const got = {
    nodes: shownNodes(),
    cells: shownCells(),
    edges: shownEdges(),
    labels: shownIndexLabels(),
  };
  return (Object.keys(want) as (keyof typeof want)[]).flatMap((part) =>
    show(asSortedRows(got[part])) === show(asSortedRows(want[part]))
      ? []
      : [
          `${part} for ${show(keys)} (${want[part].length} shown wanted, ${got[part].length} shown): got ${show(got[part])}, want ${show(want[part])} in any order`,
        ]
  );
};

/** The fills of the visible tree node and array cell resting at index `index` of `n` slots. */
export const fillsAtIndex = (index: number, n: number) => {
  const c = layout.treeNodeCenter(index);
  const p = layout.arrayCellPos(index, n);
  const circle = all('[data-heap-node] circle').find(
    (el) =>
      isShown(el) && round(num(el, 'cx')) === round(c.x) && round(num(el, 'cy')) === round(c.y)
  );
  const rect = all('[data-heap-cell] rect').find(
    (el) => isShown(el) && round(num(el, 'x')) === round(p.x) && round(num(el, 'y')) === round(p.y)
  );
  return {
    node: circle ? paint(circle, 'fill') : '<no shown node there>',
    cell: rect ? paint(rect, 'fill') : '<no shown cell there>',
  };
};

/** Visible nodes and cells not in resting colours: shape nodeFill with ink stroke, text ink. */
export const restingProblems = () => {
  const want = {
    fill: canvasTheme.nodeFill.toLowerCase(),
    stroke: canvasTheme.ink.toLowerCase(),
    text: canvasTheme.ink.toLowerCase(),
  };
  return all('[data-heap-node], [data-heap-cell]').flatMap((group) => {
    const shape = group.querySelector('circle, rect');
    if (!shape || !isShown(shape)) return [];
    const got = {
      fill: paint(shape, 'fill'),
      stroke: paint(shape, 'stroke'),
      text: paint(group.querySelector('text'), 'fill'),
    };
    const what = group.hasAttribute('data-heap-node') ? 'tree node' : 'array cell';
    return show(got) === show(want)
      ? []
      : [`${what} key ${group.getAttribute('data-heap-key')}: ${show(got)}, want ${show(want)}`];
  });
};

/** The wasm's answer for `op` on `items` (capacity 15): the reference every visualiser check uses. */
export const wasmHeapRun = (
  order: HeapOrder,
  items: readonly number[],
  op: HeapOp
): HeapRunResult => runHeapStepLog({ order, capacity: HEAP_CAPACITY, items: [...items], op });

/** Inserts `keys` in order into an empty heap of `order` through the wasm. */
export const wasmHeapLoad = (order: HeapOrder, keys: readonly number[]): number[] =>
  keys.reduce<number[]>(
    (items, key) => wasmHeapRun(order, items, { kind: 'insert', key }).items,
    []
  );
