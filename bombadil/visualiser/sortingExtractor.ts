// Bombadil extractor for the sorting drawing (GraphicalSorts). Each value is a
// `rect` bar followed by its `text` label, and the comparison pointers are
// `polygon` triangles below the labels. Faded elements stay in the DOM at
// opacity 0, so visibility is read from computed opacity (drawingHelpers.ts).
import { extract } from '@antithesishq/bombadil/browser';
import {
  drawingBox,
  drawingCenter,
  effectiveOpacity,
  isShown,
  siblingTagged,
} from './drawingHelpers.ts';
import { SELECTORS } from './extractors.ts';
import type {
  SortingBarLabel,
  SortingBarState,
  SortingPointerState,
  SortingSnapshot,
} from './sortingChecks.ts';

function readBarLabel(svg: SVGSVGElement, labelEl: Element | null, win: Window): SortingBarLabel {
  if (!labelEl || !isShown(labelEl, svg, win)) return { kind: 'missing' };
  const raw = (labelEl.textContent ?? '').trim();
  if (!/^-?\d+$/.test(raw)) return { kind: 'invalid' };
  return {
    kind: 'integer',
    value: Number(raw),
    ...drawingCenter(svg, labelEl as SVGGraphicsElement),
    opacity: effectiveOpacity(labelEl, svg, win),
  };
}

/** The sorting drawing: every shown bar with its label, and every shown pointer. */
export const sortingCell = extract((state): SortingSnapshot => {
  const win = state.window;
  const svg = state.document.querySelector(SELECTORS.drawing)?.querySelector('svg') ?? null;
  if (!svg) return { kind: 'absent' };

  const bars: SortingBarState[] = [];
  for (const rect of Array.from(svg.querySelectorAll<SVGRectElement>(':scope > rect'))) {
    if (!isShown(rect, svg, win)) continue;
    const box = drawingBox(svg, rect);
    bars.push({
      x: box.left,
      cx: box.cx,
      bottom: box.bottom,
      height: box.height,
      opacity: effectiveOpacity(rect, svg, win),
      label: readBarLabel(svg, siblingTagged(rect.nextElementSibling, 'text'), win),
    });
  }

  const shownPointers: SortingPointerState[] = [];
  for (const poly of Array.from(svg.querySelectorAll<SVGPolygonElement>(':scope > polygon'))) {
    if (!isShown(poly, svg, win)) continue;
    shownPointers.push(drawingCenter(svg, poly));
  }

  return { kind: 'drawn', bars, shownPointers };
});
