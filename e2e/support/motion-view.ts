/**
 * What a drawing (#visualiser-canvas) shows at one moment, in numbers: every visible shape,
 * with its place, colours and opacity as they are part of the way through an animation. The settled
 * recordings (tree-view.ts, list-view.ts) read a drawing by what it means; this one reads what moves.
 */

/** One shape's numbers and colours by name, such as `{ cx: 40, cy: 115, fill: '#ffffff', opacity: 1 }`. */
export type ShapeLook = Record<string, number | string>;

/** Every visible shape by name, such as `20's circle`, and `camera`, the stage's pan and zoom. */
export type MotionView = Record<string, ShapeLook>;

/**
 * Runs inside the page. A shape is named after the text drawn with it, the next one in the drawing (`head` comes
 * before its arrow instead), or `(empty)` when that text says nothing, and numbered when that name is taken. One that is
 * hidden or has no paint is left out.
 */
export function readMotion(svg: SVGSVGElement): MotionView {
  const view: MotionView = {};
  const taken = new Map<string, number>();
  const round = (value: number, places: number) => Number(value.toFixed(places));
  const aNumber = /[+-]?\d*\.?\d+(?:e[+-]?\d+)?/gi;
  /** The shape and the groups it is in, out to the drawing itself. */
  const outwards = (shape: Element) => {
    const chain: Element[] = [];
    for (let el: Element | null = shape; el && el !== svg; el = el.parentElement) chain.push(el);
    return [...chain, svg];
  };
  const opacityOf = (shape: Element) => {
    if (getComputedStyle(shape).visibility !== 'visible') return 0;
    const shown = outwards(shape).map((el) => getComputedStyle(el));
    return round(shown.reduce((opacity, style) => (style.display === 'none' ? 0 : opacity * Number(style.opacity)), 1), 2);
  };
  const paint = (el: Element, name: 'fill' | 'stroke') => {
    const colour = getComputedStyle(el)[name];
    const channels = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(colour)?.slice(1);
    return channels ? `#${channels.map((channel) => Number(channel).toString(16).padStart(2, '0')).join('')}` : colour;
  };
  const unpainted = (el: Element) => !/^(image|use)$/.test(el.tagName) && paint(el, 'fill') === 'none' && paint(el, 'stroke') === 'none';
  /** An attribute written as commands and numbers, such as a path's `d`: the commands as one string, and each number. */
  const spell = (look: ShapeLook, name: string, text: string, places: number) => {
    look[name] = (text.replace(aNumber, ' ').match(/[a-z]+/gi) ?? []).join(' ');
    (text.match(aNumber) ?? []).forEach((value, i) => (look[`${name}${i}`] = round(Number(value), places)));
  };
  const shapes = Array.from(svg.querySelectorAll('circle, ellipse, line, path, polygon, polyline, rect, image, use, text')).filter((shape) => !shape.closest('defs') && !unpainted(shape));
  shapes.forEach((shape, index) => {
    const opacity = opacityOf(shape);
    const kind = shape.tagName.toLowerCase();
    const before = shapes[index - 1];
    const label = kind === 'path' && before?.textContent === 'head' ? before : shapes.slice(index).find((later) => later.tagName.toLowerCase() === 'text');
    const base = `${label ? label.textContent || '(empty)' : '(no label)'}'s ${kind}`;
    const count = (taken.get(base) ?? 0) + 1;
    taken.set(base, count);
    if (opacity <= 0) return;
    const look: ShapeLook = { opacity, fill: paint(shape, 'fill'), stroke: paint(shape, 'stroke') };
    for (const name of ['cx', 'cy', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2', 'x', 'y', 'width', 'height']) {
      if (shape.hasAttribute(name)) look[name] = round(Number(shape.getAttribute(name)), 1);
    }
    const style = getComputedStyle(shape);
    look['stroke-width'] = round(parseFloat(style.strokeWidth), 1);
    if (style.strokeDasharray !== 'none') look['stroke-dasharray'] = style.strokeDasharray;
    if (kind === 'text') look['font-size'] = round(parseFloat(style.fontSize), 1);
    if (Number(style.fillOpacity) < 1) look['fill-opacity'] = round(Number(style.fillOpacity), 2);
    if (Number(style.strokeOpacity) < 1) look['stroke-opacity'] = round(Number(style.strokeOpacity), 2);
    for (const name of ['d', 'points']) {
      if (shape.hasAttribute(name)) spell(look, name, shape.getAttribute(name) ?? '', 1);
    }
    const moved = outwards(shape).flatMap((el) => (el === svg ? [] : (el.getAttribute('transform') ?? [])));
    if (moved.length) spell(look, 'transform', moved.join(' '), 2);
    const marker = /url\("?#([^")]+)"?\)/.exec(shape.getAttribute('marker-end') ?? '');
    const arrowhead = marker ? document.getElementById(marker[1]) : null;
    if (arrowhead) {
      look.arrowhead = paint(arrowhead, 'fill');
      look.arrowheadOpacity = round(Number(getComputedStyle(arrowhead).opacity), 2);
    }
    view[count === 1 ? base : `${base} ${count}`] = look;
  });
  const camera = new DOMMatrix(svg.style.transform);
  view.camera = { x: round(camera.e, 1), y: round(camera.f, 1), scale: round(camera.a, 2) };
  return view;
}

/** How far a number read to two decimal places, such as an opacity, may be off its recording. */
const FINE_ROUNDING = 0.011;

/**
 * How far a number may be off its recording. Labels and the camera are placed by measuring text, which differs a
 * little between operating systems. A label's height differs more: one drawn as the page opens may be measured before
 * its font has loaded, and keeps that place until it moves. The rest is computed, so it may only be off by its rounding.
 */
const toleranceOf = (shape: string, name: string): number => {
  if (/opacity$/i.test(name) || /^(scale|transform\d+)$/.test(name)) return FINE_ROUNDING;
  if (shape.includes("'s text") && name === 'y') return 2.5;
  return shape === 'camera' || (shape.includes("'s text") && name === 'x') ? 1.1 : 0.11;
};

/** Whether a shape is so faint that rounding decides if it is read as shown. */
const barelyShown = (look: ShapeLook): boolean => Number(look.opacity) <= FINE_ROUNDING;

/** Whether two colours are the same to within a shade no one would see. */
const sameColour = (was: string, is: string): boolean => {
  const channels = (colour: string) => (/^#[0-9a-f]{6}$/.test(colour) ? [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16)) : null);
  const [a, b] = [channels(was), channels(is)];
  return was === is || (a !== null && b !== null && a.every((channel, i) => Math.abs(channel - b[i]) <= 3));
};

const sameValue = (shape: string, name: string, was?: number | string, is?: number | string): boolean => {
  if (typeof was === 'number' && typeof is === 'number') return Math.abs(was - is) <= toleranceOf(shape, name);
  return typeof was === 'string' && typeof is === 'string' && sameColour(was, is);
};

const lookDifference = (shape: string, recorded: ShapeLook, replayed: ShapeLook): string | null => {
  for (const name of new Set([...Object.keys(recorded), ...Object.keys(replayed)])) {
    const [was, is] = [recorded[name], replayed[name]];
    if (!sameValue(shape, name, was, is)) return `${name} recorded ${was ?? '(nothing)'}, replayed ${is ?? '(nothing)'}`;
  }
  return null;
};

/** Each shape that differs between two views, with the first number or colour that does. Empty when they match. */
export const motionDifferences = (recorded: MotionView, replayed: MotionView): string[] =>
  [...new Set([...Object.keys(recorded), ...Object.keys(replayed)])].flatMap((shape) => {
    const [was, is] = [recorded[shape], replayed[shape]];
    if ((!was || !is) && barelyShown(was ?? is)) return [];
    if (!was) return [`${shape}: hidden in the recording, shown ${JSON.stringify(is)}`];
    if (!is) return [`${shape}: shown in the recording ${JSON.stringify(was)}, hidden`];
    const difference = lookDifference(shape, was, is);
    return difference ? [`${shape}: ${difference}`] : [];
  });
