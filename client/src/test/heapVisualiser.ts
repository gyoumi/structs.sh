import { afterEach, beforeEach } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import * as layout from '@/visualiser-src/heap-visualiser/util/layout';
import { canvasElement, resetCanvases } from './hashTableVisualiser';
import { setUpParityEnvironment } from './sortingParity';

/**
 * Shared helpers for the heap visualiser tests. They read the drawing only through the
 * `data-heap-*` attributes docs/heap.md step 2b names; items are found by `data-heap-key`, so the
 * fixture keys are distinct.
 */

export const show = (value: unknown) => JSON.stringify(value);
export const ONE = [42];
export const SEVEN = [70, 50, 60, 10, 40, 30, 20];
export const FIFTEEN = [99, 90, 80, 70, 60, 50, 40, 30, 20, 10, 9, 8, 7, 6, 5];
export const THEMES = ['light', 'dark'] as const;

/** Fresh canvases in the light theme before each test; the default theme back after it. */
export const setUpHeapCanvasEnvironment = () => {
  setUpParityEnvironment();
  beforeEach(() => {
    setCanvasTheme(canvasThemes.light);
    resetCanvases();
  });
  afterEach(() => setCanvasTheme());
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
