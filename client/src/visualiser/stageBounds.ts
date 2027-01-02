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
  // Firefox includes the camera's CSS transform in a shape's getCTM() but
  // omits it on the root SVG. Screen coordinates include it on both, so
  // converting back to drawing units cancels the current pan and zoom.
  const toSvg = svg.getScreenCTM()?.inverse();
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  svg.querySelectorAll<SVGGraphicsElement>(SHAPES).forEach((shape) => {
    if (!isShown(shape, svg)) return;
    const box = shape.getBBox();
    const ctm = shape.getScreenCTM();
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

/** The stage's `--fit-inset-…` length for `side`, or undefined when its styles don't set one. */
export const insetOf = (element: Element, side: 'top' | 'right' | 'right-until') => {
  const inset = parseFloat(getComputedStyle(element).getPropertyValue(`--fit-inset-${side}`));
  return Number.isNaN(inset) ? undefined : inset;
};

export type FitMode = 'always' | 'if-overflowing';
export type ViewTransition = 'instant' | 'smooth';

export type View =
  | { status: 'unfitted' }
  | { status: 'fitted'; x: number; y: number; scale: number; transition: ViewTransition };

const MIN_FIT_SCALE = 0.05;
const FIT_PADDING = 56;
/** The least room left at each side of a drawing that uses the stage's whole width. */
const WHOLE_WIDTH_MARGIN = 2;

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export interface FitOptions {
  mode: FitMode;
  transition: ViewTransition;
  insetTop: number;
  insetRight: number;
  /** How far down the stage `insetRight` applies. All the way by default. */
  insetRightUntil?: number;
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

/** A region of the stage, by its edges. */
type Region = { left: number; right: number; top: number; bottom: number };

const isInside = (view: { x: number; y: number; scale: number }, box: DrawingBounds, to: Region) =>
  view.x + box.x * view.scale >= to.left &&
  view.y + box.y * view.scale >= to.top &&
  view.x + (box.x + box.width) * view.scale <= to.right &&
  view.y + (box.y + box.height) * view.scale <= to.bottom;

/** Computes the transform that fits `box` inside a `width`×`height` viewport. */
export const fitView = (
  prev: View,
  box: DrawingBounds,
  viewport: { width: number; height: number },
  { mode, transition, insetTop, insetRight, insetRightUntil, minScale = 0, focus }: FitOptions
): View => {
  const { width, height } = viewport;
  const availableWidth = width - insetRight;
  const availableHeight = height - insetTop;
  const paddingX = Math.min(FIT_PADDING, availableWidth * 0.05);
  const paddingY = Math.min(FIT_PADDING, availableHeight * 0.08);
  const edgeMarginX = Math.min(12, paddingX * 0.5);
  const edgeMarginY = Math.min(12, paddingY * 0.5);
  const scale = clamp(
    Math.min(
      (availableWidth - paddingX * 2) / box.width,
      (availableHeight - paddingY * 2) / box.height
    ),
    MIN_FIT_SCALE,
    1.25
  );
  // A node about to appear is the focus before the drawing reaches that far.
  const drawing = unionBounds(box, focus ?? null) ?? box;
  /** Where the whole width is free, under what `insetRight` keeps clear of. */
  const under: Region | null =
    insetRightUntil === undefined
      ? null
      : {
          left: WHOLE_WIDTH_MARGIN,
          right: width - WHOLE_WIDTH_MARGIN,
          top: insetRightUntil,
          bottom: height - edgeMarginY,
        };
  if (mode === 'if-overflowing' && prev.status === 'fitted') {
    const beside: Region = {
      left: edgeMarginX,
      right: availableWidth - edgeMarginX,
      top: insetTop + edgeMarginY,
      bottom: height - edgeMarginY,
    };
    const wholeUnder = under !== null && prev.scale === minScale && isInside(prev, drawing, under);
    if (wholeUnder || isInside(prev, box, beside)) return prev;
  }
  const smooth = transition === 'smooth' && prev.status === 'fitted' ? 'smooth' : 'instant';
  if (scale < minScale) {
    const middleY = insetTop + availableHeight / 2 - minScale * (drawing.y + drawing.height / 2);
    if (under) {
      const highest = under.top + edgeMarginY - minScale * drawing.y;
      const whole = {
        scale: minScale,
        x: width / 2 - minScale * (drawing.x + drawing.width / 2),
        y: Math.max(middleY, highest),
      };
      if (isInside(whole, drawing, under)) {
        return { status: 'fitted', ...whole, transition: smooth };
      }
    }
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
        : middleY;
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
