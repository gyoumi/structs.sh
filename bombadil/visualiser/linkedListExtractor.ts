// Bombadil extractor for the linked list drawing (GraphicalLinkedList). The
// canvas draws, in order: the head label and its arrow, then for each node its
// outgoing arrow (`path`), its `circle` and its value (`text`), plus the
// `g#current` and `g#prev` marker groups. Faded elements stay in the DOM at
// opacity 0, so visibility is read from computed opacity.
import { extract } from '@antithesishq/bombadil/browser';
import { SELECTORS, labelOf, operationInputs } from './extractors.ts';
import {
  parseLinkedListExpectedCount,
  type LinkedListArrowState,
  type LinkedListNodeLabel,
  type LinkedListNodeState,
  type LinkedListPointerState,
  type LinkedListSnapshot,
} from './linkedListChecks.ts';
import { classifyVisualiserInputKind } from './parsers.ts';

/**
 * Above this an element counts as shown. At `complete` VisualiserController is
 * within 1ms of the end of a 500ms fade, so faded elements sit at opacity
 * <= 0.002 while shown ones sit at 1.
 */
const OPACITY_VISIBLE = 0.05;

/**
 * How strongly `el` shows inside the drawing, from 0 to 1. It stops below
 * `rootSvg`, whose `opacity: 0` only means the stage camera has not fitted yet.
 */
function effectiveOpacity(el: Element, rootSvg: Element, win: Window): number {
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

const isShown = (el: Element, svg: Element, win: Window): boolean =>
  effectiveOpacity(el, svg, win) > OPACITY_VISIBLE;

/** Transform from `shape`'s local SVG units into `svg`'s drawing units (camera removed). */
function toDrawingMatrix(svg: SVGSVGElement, shape: SVGGraphicsElement): DOMMatrix {
  const fromScreen = svg.getScreenCTM()?.inverse();
  const onScreen = shape.getScreenCTM();
  return fromScreen && onScreen ? fromScreen.multiply(onScreen) : new DOMMatrix();
}

/** `shape`'s centre in the drawing's own units (as `drawingBox` in e2e/support/drawing-geometry.ts). */
function drawingCenter(svg: SVGSVGElement, shape: SVGGraphicsElement): { cx: number; cy: number } {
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
  return {
    cx: (Math.min(...xs) + Math.max(...xs)) / 2,
    cy: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
}

function readPointer(svg: SVGSVGElement, group: Element | undefined, win: Window): LinkedListPointerState {
  if (!group) return { kind: 'hidden' };
  const triangle = group.querySelector<SVGGraphicsElement>('path');
  if (triangle === null || !isShown(triangle, svg, win)) return { kind: 'hidden' };
  return { kind: 'shown', ...drawingCenter(svg, triangle) };
}

function readArrow(svg: SVGSVGElement, path: Element | null, win: Window): LinkedListArrowState {
  if (!path || !(path instanceof SVGGeometryElement) || !isShown(path, svg, win)) {
    return { kind: 'hidden' };
  }
  const length = path.getTotalLength();
  if (!(length > 0)) return { kind: 'hidden' };
  const matrix = toDrawingMatrix(svg, path);
  const startLocal = path.getPointAtLength(0);
  const endLocal = path.getPointAtLength(length);
  const start = new DOMPoint(startLocal.x, startLocal.y).matrixTransform(matrix);
  const end = new DOMPoint(endLocal.x, endLocal.y).matrixTransform(matrix);
  return { kind: 'shown', startX: start.x, startY: start.y, endX: end.x, endY: end.y };
}

function readNodeLabel(svg: SVGSVGElement, labelEl: Element | null, win: Window): LinkedListNodeLabel {
  if (!labelEl || !isShown(labelEl, svg, win)) return { kind: 'missing' };
  const raw = (labelEl.textContent ?? '').trim();
  return /^-?\d+$/.test(raw) ? { kind: 'integer', value: Number(raw) } : { kind: 'invalid' };
}

const siblingTagged = (el: Element | null | undefined, tag: string): Element | null =>
  el && el.tagName.toLowerCase() === tag ? el : null;

/** How many nodes the operations panel's index input implies the list holds. */
function expectedCountOf(doc: Document): number | null {
  const section = doc.querySelector(SELECTORS.operations);
  if (!section) return null;
  const selectedOp =
    section.querySelector('[role="radio"][aria-checked="true"]')?.textContent?.trim() ?? null;
  const indexInput = operationInputs(section).find(
    (input) =>
      classifyVisualiserInputKind(input.getAttribute('inputmode'), labelOf(doc, input)) === 'index',
  );
  return parseLinkedListExpectedCount(selectedOp, indexInput?.getAttribute('placeholder'));
}

type SvgJsNode = { instance?: { _timeline?: { active?: () => boolean } } };

/**
 * Whether svg.js is still animating part of the drawing on an element's own
 * timeline. Loading or generating a list (`session.loadData`, `generate`)
 * fades its nodes in this way, outside any run, while the readout is idle;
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

/** The linked list drawing: head, curr and prev markers, and every shown node. */
export const linkedListCell = extract((state): LinkedListSnapshot => {
  const doc = state.document;
  const win = state.window;
  const svg = doc.querySelector(SELECTORS.drawing)?.querySelector('svg') ?? null;
  if (!svg) return { kind: 'absent' };
  if (svg.children.length === 0) return { kind: 'empty-svg' };

  const headTexts = Array.from(svg.querySelectorAll(':scope > text')).filter(
    (text) => (text.textContent ?? '').trim() === 'head' && isShown(text, svg, win),
  );
  const headArrow = readArrow(svg, siblingTagged(headTexts[0]?.nextElementSibling, 'path'), win);
  const currGroups = Array.from(svg.querySelectorAll(':scope > g#current'));
  const prevGroups = Array.from(svg.querySelectorAll(':scope > g#prev'));

  const nodes: LinkedListNodeState[] = [];
  let span: { min: number; max: number } | null = null;
  for (const circle of Array.from(svg.querySelectorAll<SVGCircleElement>(':scope > circle'))) {
    const { cx, cy } = drawingCenter(svg, circle);
    // Every circle counts towards the span, so a marker beside a node fading
    // out during deleteNode stays anchored. Deleted circles remain at opacity 0
    // until the next Clear/New, so this span is conservative (never too narrow).
    if (Number.isFinite(cx)) {
      span =
        span === null
          ? { min: cx, max: cx }
          : { min: Math.min(span.min, cx), max: Math.max(span.max, cx) };
    }
    if (!isShown(circle, svg, win)) continue;
    nodes.push({
      cx,
      cy,
      label: readNodeLabel(svg, siblingTagged(circle.nextElementSibling, 'text'), win),
      arrow: readArrow(svg, siblingTagged(circle.previousElementSibling, 'path'), win),
    });
  }

  return {
    kind: 'drawn',
    headLabelCount: headTexts.length,
    headArrow,
    currGroupCount: currGroups.length,
    prevGroupCount: prevGroups.length,
    curr: readPointer(svg, currGroups[0], win),
    prev: readPointer(svg, prevGroups[0], win),
    nodes,
    allNodeCxSpan: span,
    expectedCount: expectedCountOf(doc),
  };
});
