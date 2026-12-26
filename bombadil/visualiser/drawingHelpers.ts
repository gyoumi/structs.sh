// Shared helpers for Bombadil extractors that read the visualiser's svg.js
// drawing. Geometry is read in the drawing's own units with the stage camera
// removed. Whether a faded part shows is in shared/opacity.ts.
import { extract } from '@antithesishq/bombadil/browser';
import { SELECTORS } from './extractors.ts';
import { isFadeStuck, readFade, watchFade, type AnimatedNode, type FadeWatch } from './fadeChecks.ts';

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

let fadeWatch: FadeWatch = { status: 'still' };

/**
 * The fade svg.js is playing on the drawing's own timelines, and whether it is
 * stuck. Loading or generating data (`session.loadData`, `generate`) fades the
 * drawing in this way, outside any run, while the readout is idle; a run's
 * animations play on VisualiserController's timeline instead.
 */
export const drawingFadeCell = extract((state): { watch: FadeWatch; stuck: boolean } => {
  const svg = state.document.querySelector(SELECTORS.drawing)?.querySelector('svg');
  const nodes = Array.from(svg?.querySelectorAll('*') ?? []) as unknown as AnimatedNode[];
  const now = Date.now();
  fadeWatch = watchFade(fadeWatch, readFade(nodes, state.window.performance.timeOrigin), now);
  return { watch: fadeWatch, stuck: isFadeStuck(fadeWatch, now) };
});

/** Whether the drawing is still fading in. */
export const isDrawingFading = (): boolean => drawingFadeCell.current.watch.status === 'fading';
