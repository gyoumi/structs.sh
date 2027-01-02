import { afterEach, beforeAll } from 'vitest';

/**
 * jsdom has no SVG layout, so `getBBox()` doesn't exist there. svg.js asks for it whenever it
 * moves a shape by its corner: sorting's pointer is placed with `polygon.x(...)` and
 * `polygon.y(...)`, which read the polygon's box first. A box of zeros (what the sorting parity
 * tests stub) puts that pointer in the wrong place, so these tests give each shape the box a
 * browser would: from a rect's x/y/width/height, a polygon's points, a circle's centre and radius,
 * a line's ends. Text gets an empty box at its own x/y, which is where centred text
 * (`text-anchor: middle`, `dominant-baseline: middle`) has its centre. Anything else gets zeros.
 */
/** How far every text's box sits below its own y, once loadWebFont has been called. */
let textBoxDrop = 0;

/**
 * The page's web font arriving after text was drawn with the fallback font: from now on
 * every text's box sits `by` below its own y, as the real font's box does. svg.js centres a
 * label from its box, so a label centred before this stays put, and one centred again after
 * it moves up by `by`. In a browser that is 0.85 px for the list's labels (step 5d in
 * docs/structs-compiler.md, under "Playing the steps"). Undone after each test.
 */
export const loadWebFont = (by = 0.85) => {
  textBoxDrop = by;
};

const attr = (el: Element, name: string) => {
  const value = Number(el.getAttribute(name));
  return Number.isFinite(value) ? value : 0;
};

const boxOfPoints = (points: number[]) => {
  const xs = points.filter((_, i) => i % 2 === 0);
  const ys = points.filter((_, i) => i % 2 === 1);
  if (xs.length === 0 || ys.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
};

export const layoutBox = (el: Element) => {
  switch (el.tagName.toLowerCase()) {
    case 'rect':
    case 'image':
    case 'foreignobject':
    case 'use':
      return {
        x: attr(el, 'x'),
        y: attr(el, 'y'),
        width: attr(el, 'width'),
        height: attr(el, 'height'),
      };
    case 'polygon':
    case 'polyline':
      return boxOfPoints(
        (el.getAttribute('points') ?? '')
          .trim()
          .split(/[\s,]+/)
          .filter(Boolean)
          .map(Number)
      );
    case 'circle': {
      const r = attr(el, 'r');
      return { x: attr(el, 'cx') - r, y: attr(el, 'cy') - r, width: 2 * r, height: 2 * r };
    }
    case 'ellipse': {
      const rx = attr(el, 'rx');
      const ry = attr(el, 'ry');
      return { x: attr(el, 'cx') - rx, y: attr(el, 'cy') - ry, width: 2 * rx, height: 2 * ry };
    }
    case 'line':
      return boxOfPoints([attr(el, 'x1'), attr(el, 'y1'), attr(el, 'x2'), attr(el, 'y2')]);
    case 'text':
    case 'tspan':
      return { x: attr(el, 'x'), y: attr(el, 'y') + textBoxDrop, width: 0, height: 0 };
    default:
      return { x: 0, y: 0, width: 0, height: 0 };
  }
};

/**
 * With paths and groups too: a path's box from the points in its `d` (exact for
 * straight lines, such as the linked list's `curr` and `prev` arrows, and the
 * control points' box for curves), and a group's from its children's. svg.js
 * moves a group, such as a list pointer, by its box.
 */
export const layoutBoxWithGroups = (el: Element): ReturnType<typeof layoutBox> => {
  switch (el.tagName.toLowerCase()) {
    case 'path':
      return boxOfPoints(
        (el.getAttribute('d') ?? '').match(/-?\d*\.?\d+(?:e-?\d+)?/gi)?.map(Number) ?? []
      );
    case 'g': {
      const boxes = [...el.children].map(layoutBoxWithGroups);
      return boxOfPoints(boxes.flatMap((b) => [b.x, b.y, b.x + b.width, b.y + b.height]));
    }
    default:
      return layoutBox(el);
  }
};

/**
 * Gives SVG elements a `getBBox()` from their own geometry for every test in
 * the file, and with `groups`, paths and groups a box too.
 */
export const stubSvgLayout = ({ groups = false }: { groups?: boolean } = {}) => {
  const box = groups ? layoutBoxWithGroups : layoutBox;
  beforeAll(() => {
    (SVGElement.prototype as unknown as SVGGraphicsElement).getBBox = function getBBox(
      this: SVGElement
    ) {
      return box(this) as DOMRect;
    };
  });
  afterEach(() => {
    textBoxDrop = 0;
  });
};
