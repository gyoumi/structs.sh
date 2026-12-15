/**
 * Helpers that run inside the page to judge a visualiser drawing's shapes: whether a shape's paint shows, and
 * where a shape is in the drawing's own units. They use nothing outside themselves, so a reader can pass their
 * source into the page (`paintShows.toString()`). The sorting reader (sorting-view.ts) and the linked list reader
 * (list-view.ts) both use them.
 */

/** A box in a drawing's own units. */
export interface DrawingBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
  cx: number;
  cy: number;
}

/**
 * Runs inside the page: whether a computed style's paint shows, so a shape filled with nothing, with
 * fill-opacity 0, or with a colour whose alpha is 0 (`transparent`, `rgba(…, 0)`, `rgb(… / 0)`) counts as hidden.
 */
export function paintShows(style: CSSStyleDeclaration): boolean {
  if (style.fill === 'none' || style.fill === 'transparent' || Number(style.fillOpacity) === 0) return false;
  const comma = /^rgba?\(([^)]*)\)$/.exec(style.fill)?.[1].split(',');
  const slash = /\/\s*([\d.]+)(%?)\s*\)$/.exec(style.fill);
  const alpha = slash ? Number(slash[1]) / (slash[2] ? 100 : 1) : comma?.length === 4 ? Number(comma[3]) : 1;
  return alpha > 0;
}

/**
 * Runs inside the page: whether a computed style's stroke shows, so a line stroked with nothing, with
 * stroke-opacity 0, a width of 0, or a colour whose alpha is 0 counts as hidden.
 */
export function strokeShows(style: CSSStyleDeclaration): boolean {
  if (style.stroke === 'none' || style.stroke === 'transparent' || Number(style.strokeOpacity) === 0) return false;
  if (!(parseFloat(style.strokeWidth) > 0)) return false;
  const comma = /^rgba?\(([^)]*)\)$/.exec(style.stroke)?.[1].split(',');
  const slash = /\/\s*([\d.]+)(%?)\s*\)$/.exec(style.stroke);
  const alpha = slash ? Number(slash[1]) / (slash[2] ? 100 : 1) : comma?.length === 4 ? Number(comma[3]) : 1;
  return alpha > 0;
}

/**
 * Runs inside the page: `shape`'s box in the drawing's own units, with any transform on it or its groups
 * applied, and the drawing's own place on screen (the stage camera's pan and zoom) taken back out.
 */
export function drawingBox(svg: SVGSVGElement | SVGElement, shape: SVGGraphicsElement): DrawingBox {
  const box = shape.getBBox();
  const fromScreen = (svg as SVGGraphicsElement).getScreenCTM()?.inverse();
  const onScreen = shape.getScreenCTM();
  const matrix = fromScreen && onScreen ? fromScreen.multiply(onScreen) : new DOMMatrix();
  const corners = [
    [box.x, box.y],
    [box.x + box.width, box.y],
    [box.x, box.y + box.height],
    [box.x + box.width, box.y + box.height],
  ].map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix));
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { left, right, top, bottom, cx: (left + right) / 2, cy: (top + bottom) / 2 };
}

/**
 * Runs inside the page: how strongly `element` shows, from 0 to 1. It is the product of the opacity of the
 * element and of every ancestor up to the document, so fading the stage or the page around the drawing counts;
 * it is 0 when any of them has display: none, or the element has visibility hidden or collapse.
 */
export function shownStrength(element: Element): number {
  let value = 1;
  for (let el: Element | null = element; el; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (style.display === 'none') return 0;
    if (el === element && (style.visibility === 'hidden' || style.visibility === 'collapse')) return 0;
    value *= Number(style.opacity);
  }
  return value;
}
