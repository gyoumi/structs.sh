// Shared helpers for Bombadil extractors that read the visualiser's svg.js
// drawing. Faded elements stay in the DOM at opacity 0, so visibility is read
// from computed opacity, and geometry is read in the drawing's own units with
// the stage camera removed.
import { extract } from '@antithesishq/bombadil/browser';
import { SELECTORS } from './extractors.ts';

/**
 * Above this an element counts as shown. At `complete` VisualiserController is
 * within 1ms of the end of a 500ms fade, so faded elements sit at opacity
 * <= 0.002 while shown ones sit at 1.
 */
export const OPACITY_VISIBLE = 0.05;

/**
 * How strongly `el` shows inside the drawing, from 0 to 1. It stops below
 * `rootSvg`, whose `opacity: 0` only means the stage camera has not fitted yet.
 */
export function effectiveOpacity(el: Element, rootSvg: Element, win: Window): number {
  let value = 1;
  for (let node: Element | null = el; node && node !== rootSvg; node = node.parentElement) {
    const style = win.getComputedStyle(node);
    if (style.display === 'none') return 0;
    if (style.visibility === 'hidden' || style.visibility === 'collapse') return 0;
    const opacity = Number(style.opacity);
    value *= Number.isFinite(opacity) ? opacity : 1;
  }
  return value;
}

export const isShown = (el: Element, svg: Element, win: Window): boolean =>
  effectiveOpacity(el, svg, win) > OPACITY_VISIBLE;

/** Transform from `shape`'s local SVG units into `svg`'s drawing units (camera removed). */
export function toDrawingMatrix(svg: SVGSVGElement, shape: SVGGraphicsElement): DOMMatrix {
  const fromScreen = svg.getScreenCTM()?.inverse();
  const onScreen = shape.getScreenCTM();
  return fromScreen && onScreen ? fromScreen.multiply(onScreen) : new DOMMatrix();
}

/** An axis-aligned box in the drawing's own units. */
export type DrawingBox = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  cx: number;
  cy: number;
  width: number;
  height: number;
};

/** `shape`'s bounding box in the drawing's own units (as `drawingBox` in e2e/support/drawing-geometry.ts). */
export function drawingBox(svg: SVGSVGElement, shape: SVGGraphicsElement): DrawingBox {
  const box = shape.getBBox();
  const matrix = toDrawingMatrix(svg, shape);
  const corners = [
    [box.x, box.y],
    [box.x + box.width, box.y],
    [box.x, box.y + box.height],
    [box.x + box.width, box.y + box.height],
  ].map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix));
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  return {
    left,
    right,
    top,
    bottom,
    cx: (left + right) / 2,
    cy: (top + bottom) / 2,
    width: right - left,
    height: bottom - top,
  };
}

/** `shape`'s centre in the drawing's own units. */
export function drawingCenter(
  svg: SVGSVGElement,
  shape: SVGGraphicsElement,
): { cx: number; cy: number } {
  const { cx, cy } = drawingBox(svg, shape);
  return { cx, cy };
}

/** `el` when it is a `tag` element, else null. */
export const siblingTagged = (el: Element | null | undefined, tag: string): Element | null =>
  el && el.tagName.toLowerCase() === tag ? el : null;

type SvgJsNode = { instance?: { _timeline?: { active?: () => boolean } } };

/**
 * Whether svg.js is still animating part of the drawing on an element's own
 * timeline. Loading or generating data (`session.loadData`, `generate`)
 * fades the drawing in this way, outside any run, while the readout is idle;
 * a run's animations play on VisualiserController's timeline instead.
 */
export const drawingSelfAnimatingCell = extract((state): boolean => {
  const svg = state.document.querySelector(SELECTORS.drawing)?.querySelector('svg') ?? null;
  if (!svg) return false;
  return Array.from(svg.querySelectorAll('*')).some((el) => {
    const timeline = (el as unknown as SvgJsNode).instance?._timeline;
    return typeof timeline?.active === 'function' && timeline.active();
  });
});
