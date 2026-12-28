import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { unionBounds } from '@/visualiser-src/common/bounds';
import { nodeDiameter } from '@/visualiser-src/common/constants';

/**
 * The smallest scale a list or a hash table is drawn at: nodes are never narrower than the 24.33px they
 * have when a 6-node list fits a 390px phone. A bigger drawing is panned to follow the step instead.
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

/** A stretch of one axis. */
type Span = { start: number; length: number };

type Pan = {
  /** The view before, and its offset on this axis. */
  prev: { status: 'unfitted' } | { status: 'fitted'; scale: number; offset: number };
  scale: number;
  padding: number;
  stage: Span;
  drawing: Span;
  focus: Span | null;
};

/**
 * Where to put a drawing on an axis it is too big for at `scale`: with `focus` in view (centred when
 * it is near an edge), else with the same point at the centre as before, else from its start. The
 * drawing's ends never move past the stage's padding.
 */
const panAlong = ({ prev, scale, padding, stage, drawing, focus }: Pan) => {
  const atStart = stage.start + padding - scale * drawing.start;
  const atEnd = stage.start + stage.length - padding - scale * (drawing.start + drawing.length);
  const middle = stage.start + stage.length / 2;
  const centred = focus ? middle - scale * (focus.start + focus.length / 2) : atStart;
  if (prev.status === 'unfitted') return clamp(centred, atEnd, atStart);
  if (!focus) {
    const sameCentre = middle - (scale * (middle - prev.offset)) / prev.scale;
    return clamp(sameCentre, atEnd, atStart);
  }
  const margin = Math.max(padding, focus.length * scale);
  const start = prev.offset + scale * focus.start - stage.start;
  const inView =
    Math.abs(prev.scale - scale) < 1e-6 &&
    start >= margin &&
    start + scale * focus.length <= stage.length - margin;
  return clamp(inView ? prev.offset : centred, atEnd, atStart);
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
    // A node about to appear is the focus before the drawing reaches that far.
    const drawing = unionBounds(box, focus ?? null) ?? box;
    const x = panAlong({
      prev: prev.status === 'fitted' ? { ...prev, offset: prev.x } : prev,
      scale: minScale,
      padding: paddingX,
      stage: { start: 0, length: availableWidth },
      drawing: { start: drawing.x, length: drawing.width },
      focus: focus ? { start: focus.x, length: focus.width } : null,
    });
    const y =
      minScale * drawing.height > availableHeight - 2 * paddingY
        ? panAlong({
            prev: prev.status === 'fitted' ? { ...prev, offset: prev.y } : prev,
            scale: minScale,
            padding: paddingY,
            stage: { start: insetTop, length: availableHeight },
            drawing: { start: drawing.y, length: drawing.height },
            focus: focus ? { start: focus.y, length: focus.height } : null,
          })
        : insetTop + availableHeight / 2 - minScale * (drawing.y + drawing.height / 2);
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
