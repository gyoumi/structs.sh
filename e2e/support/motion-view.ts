/**
 * What a tree or list drawing (#visualiser-canvas) shows at one moment, in numbers: every visible circle, line,
 * path and text, with its place, colours and opacity as they are part of the way through an animation. The settled
 * recordings (tree-view.ts, list-view.ts) read a drawing by what it means; this one reads what moves.
 */

/** One shape's numbers and colours by name, such as `{ cx: 40, cy: 115, fill: '#ffffff', opacity: 1 }`. */
export type ShapeLook = Record<string, number | string>;

/** Every visible shape by name, such as `20's circle`, and `camera`, the stage's pan and zoom. */
export type MotionView = Record<string, ShapeLook>;

/**
 * Runs inside the page. A shape is named after the text drawn with it, the next one in the drawing (`head` comes
 * before its arrow instead), and numbered when that name is taken. A hidden shape is left out.
 */
export function readMotion(svg: SVGSVGElement): MotionView {
  const view: MotionView = {};
  const taken = new Map<string, number>();
  const round = (value: number, places: number) => Number(value.toFixed(places));
  const numbers = (text: string) => (text.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []).map((n) => round(Number(n), 1));
  const opacityOf = (shape: Element) => {
    let opacity = 1;
    for (let el: Element | null = shape; el && el !== svg; el = el.parentElement) opacity *= Number(el.getAttribute('opacity') ?? 1);
    return round(opacity, 2);
  };
  const paint = (el: Element, name: string) => (el.getAttribute(name) ?? 'none').toLowerCase();
  const shapes = Array.from(svg.querySelectorAll('circle, line, path, text')).filter((shape) => !shape.closest('defs'));
  shapes.forEach((shape, index) => {
    const opacity = opacityOf(shape);
    const kind = shape.tagName.toLowerCase();
    const before = shapes[index - 1];
    const label = kind === 'path' && before?.textContent === 'head' ? before : shapes.slice(index).find((later) => later.tagName.toLowerCase() === 'text');
    const base = `${label?.textContent ?? '(no label)'}'s ${kind}`;
    const count = (taken.get(base) ?? 0) + 1;
    taken.set(base, count);
    if (opacity <= 0) return;
    const look: ShapeLook = { opacity, fill: paint(shape, 'fill'), stroke: paint(shape, 'stroke') };
    const number = (name: string) => {
      look[name] = round(Number(shape.getAttribute(name)), 1);
    };
    if (kind === 'circle') ['cx', 'cy', 'r'].forEach(number);
    if (kind === 'line') ['x1', 'y1', 'x2', 'y2'].forEach(number);
    if (kind === 'text') ['x', 'y', 'font-size'].forEach(number);
    if (kind === 'path') numbers(shape.getAttribute('d') ?? '').forEach((value, i) => (look[`d${i}`] = value));
    const moved = shape.closest('[transform]')?.getAttribute('transform');
    if (moved) look.transform = numbers(moved).join(' ');
    const marker = /url\("?#([^")]+)"?\)/.exec(shape.getAttribute('marker-end') ?? '');
    const arrowhead = marker ? document.getElementById(marker[1]) : null;
    if (arrowhead) {
      look.arrowhead = paint(arrowhead, 'fill');
      look.arrowheadOpacity = round(Number(arrowhead.getAttribute('opacity') ?? 1), 2);
    }
    view[count === 1 ? base : `${base} ${count}`] = look;
  });
  const camera = new DOMMatrix(svg.style.transform);
  view.camera = { x: round(camera.e, 1), y: round(camera.f, 1), scale: round(camera.a, 2) };
  return view;
}

/**
 * How far a number may be off its recording. Labels and the camera are placed by measuring text, which differs a
 * little between operating systems. The rest is computed, so it may only be off by its rounding.
 */
const toleranceOf = (shape: string, name: string): number => {
  if (name === 'opacity' || name === 'arrowheadOpacity' || name === 'scale') return 0.021;
  return shape === 'camera' || shape.includes("'s text") ? 1.1 : 0.11;
};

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
    if (!was) return [`${shape}: hidden in the recording, shown ${JSON.stringify(is)}`];
    if (!is) return [`${shape}: shown in the recording ${JSON.stringify(was)}, hidden`];
    const difference = lookDifference(shape, was, is);
    return difference ? [`${shape}: ${difference}`] : [];
  });
