import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { nodeDiameter } from '@/visualiser-src/common/constants';

/**
 * The smallest scale a visualiser draws at: nodes are never narrower than the 24.33px they have when
 * a 6-node list fits a 390px phone. A bigger drawing is panned to follow the step instead.
 */
export const MIN_READABLE_SCALE = 24.33 / nodeDiameter;

const SHAPES = 'circle, ellipse, line, path, polygon, polyline, rect, text, image';

const isShown = (element: Element, root: Element) => {
  if (element.closest('defs, marker, clipPath, mask, pattern, symbol')) return false;
  for (let node: Element | null = element; node && node !== root; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return false;
    }
  }
  return true;
};

/**
 * The bounds of what is visible in the drawing, in its own units. Deleted nodes are faded out rather
 * than removed so playback can rewind, and `getBBox()` would still count them.
 */
export const visibleBounds = (svg: SVGSVGElement) => {
  const toSvg = svg.getCTM()?.inverse();
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  svg.querySelectorAll<SVGGraphicsElement>(SHAPES).forEach((shape) => {
    if (!isShown(shape, svg)) return;
    const box = shape.getBBox();
    const ctm = shape.getCTM();
    if (!ctm || !toSvg || (box.width === 0 && box.height === 0)) return;
    const matrix = toSvg.multiply(ctm);
    [
      [box.x, box.y],
      [box.x + box.width, box.y],
      [box.x, box.y + box.height],
      [box.x + box.width, box.y + box.height],
    ].forEach(([x, y]) => {
      const point = new DOMPoint(x, y).matrixTransform(matrix);
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    });
  });
  if (minX === Infinity) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
};

/** Smallest box enclosing `a` and `b`, or whichever is present. */
export const unionBounds = (
  a: DrawingBounds | null,
  b: DrawingBounds | null
): DrawingBounds | null => {
  if (!a) return b;
  if (!b) return a;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
};

export const insetOf = (element: Element, side: 'top' | 'right') =>
  parseFloat(getComputedStyle(element).getPropertyValue(`--fit-inset-${side}`)) || 0;

export type FitMode = 'always' | 'if-overflowing';
export type ViewTransition = 'instant' | 'smooth';

export type View =
  | { status: 'unfitted' }
  | { status: 'fitted'; x: number; y: number; scale: number; transition: ViewTransition };

const MIN_FIT_SCALE = 0.05;
const FIT_PADDING = 56;

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export interface FitOptions {
  mode: FitMode;
  transition: ViewTransition;
  insetTop: number;
  insetRight: number;
  /** The smallest scale to draw at. A drawing too big for the stage at it is panned instead of shrunk. */
  minScale?: number;
  /** The part of the drawing to keep in view when the drawing is panned. */
  focus?: DrawingBounds | null;
}

/** A stretch along one axis: where it starts and how long it is. */
type Span = { start: number; length: number };

type Pan = { prev: View; scale: number; padding: number; stage: Span; drawing: Span };

/**
 * Where to put a drawing longer than the stage along one axis at `scale`, given its offset
 * `prevOffset` in `prev`: with `focus` in view (centred when it is near an edge), else with the same
 * point at the centre as before, else from its start. Its ends never move past the stage's padding.
 */
const panAlong = (
  { prev, scale, padding, stage, drawing }: Pan,
  prevOffset: number,
  focus: Span | null
) => {
  const first = stage.start + padding - scale * drawing.start;
  const last = stage.start + stage.length - padding - scale * (drawing.start + drawing.length);
  const middle = stage.start + stage.length / 2;
  const centred = focus ? middle - scale * (focus.start + focus.length / 2) : first;
  if (prev.status !== 'fitted') return clamp(centred, last, first);
  if (!focus) {
    const sameCentre = middle - (scale * (middle - prevOffset)) / prev.scale;
    return clamp(sameCentre, last, first);
  }
  const margin = Math.max(padding, focus.length * scale);
  const near = prevOffset + scale * focus.start - stage.start;
  const inView =
    Math.abs(prev.scale - scale) < 1e-6 &&
    near >= margin &&
    near + scale * focus.length <= stage.length - margin;
  return clamp(inView ? prevOffset : centred, last, first);
};

/** Computes the transform that fits `box` inside a `width`×`height` viewport. */
export const fitView = (
  prev: View,
  box: DrawingBounds,
  viewport: { width: number; height: number },
  { mode, transition, insetTop, insetRight, minScale = 0, focus }: FitOptions
): View => {
  const { width, height } = viewport;
  const availableWidth = width - insetRight;
  const availableHeight = height - insetTop;
  const paddingX = Math.min(FIT_PADDING, availableWidth * 0.05);
  const paddingY = Math.min(FIT_PADDING, availableHeight * 0.08);
  const edgeMarginX = Math.min(12, paddingX * 0.5);
  const edgeMarginY = Math.min(12, paddingY * 0.5);
  if (mode === 'if-overflowing' && prev.status === 'fitted') {
    const left = prev.x + box.x * prev.scale;
    const top = prev.y + box.y * prev.scale;
    const right = left + box.width * prev.scale;
    const bottom = top + box.height * prev.scale;
    const inside =
      left >= edgeMarginX &&
      top >= insetTop + edgeMarginY &&
      right <= width - insetRight - edgeMarginX &&
      bottom <= height - edgeMarginY;
    if (inside) return prev;
  }
  const scale = clamp(
    Math.min(
      (availableWidth - paddingX * 2) / box.width,
      (availableHeight - paddingY * 2) / box.height
    ),
    MIN_FIT_SCALE,
    1.25
  );
  const smooth = transition === 'smooth' && prev.status === 'fitted' ? 'smooth' : 'instant';
  if (scale < minScale) {
    const shared = { prev, scale: minScale };
    const x = panAlong(
      {
        ...shared,
        padding: paddingX,
        stage: { start: 0, length: availableWidth },
        drawing: { start: box.x, length: box.width },
      },
      prev.status === 'fitted' ? prev.x : 0,
      focus ? { start: focus.x, length: focus.width } : null
    );
    const overflowsY = minScale * box.height > availableHeight - 2 * paddingY;
    const y = overflowsY
      ? panAlong(
          {
            ...shared,
            padding: paddingY,
            stage: { start: insetTop, length: availableHeight },
            drawing: { start: box.y, length: box.height },
          },
          prev.status === 'fitted' ? prev.y : 0,
          focus ? { start: focus.y, length: focus.height } : null
        )
      : insetTop + availableHeight / 2 - minScale * (box.y + box.height / 2);
    return { status: 'fitted', scale: minScale, x, y, transition: smooth };
  }
  return {
    status: 'fitted',
    scale,
    x: availableWidth / 2 - scale * (box.x + box.width / 2),
    y: insetTop + availableHeight / 2 - scale * (box.y + box.height / 2),
    transition: smooth,
  };
};
