import { drawingBox, paintShows, shownStrength, strokeShows } from './drawing-geometry';

/**
 * How the linked list visualiser's drawing (#visualiser-canvas) is read, and how a reading is written out for
 * assertions. Only this file knows how the drawing is built. Each node is a <path> (its arrow), then a <circle>,
 * then the <text> of its value. The word `head` is a <text> centred at (26, 148) in the drawing's own units,
 * followed by the head arrow's <path>. `curr` and `prev` are the groups #current and #prev: a triangle and its
 * label. All positions below were measured from today's build (dev at 8acafb3c) and follow its code
 * (getPointerPath in client/src/visualiser-src/linked-list-visualiser/util/util.ts):
 *
 * - A node on the row is centred at x = 128 + 102 × place, y = 150; its circle is 50 across (without the stroke),
 *   filled and stroked. Its number is centred on it (to within 1.5), filled, unstroked, and the size the same
 *   digits take in today's font (Fredoka at weight 600, 24 high for one or two digits), to within 1.5 each way.
 *   A node below the row, where insert and prepend first draw a node, is centred at x = 78 + 102 × gap,
 *   y = 238.3: gap g is under the space before place g.
 * - An arrow is a path whose arrowhead (its computed marker-end) is a 15 by 15 triangle centred on the path's end
 *   and turned to its direction, so its tip is 7.5 past the end. The tip is worked out from the marker's own
 *   geometry and the path's transformed end and direction, and it lands 26 from the centre of the node it reaches.
 *   A straight arrow runs along the line between the two centres, from 26 out of its own node to 33.5 short of the
 *   other. A curved one is today's quadratic: from 18.4 right of and above its node's centre, through a control
 *   point at y = 45, to 23.7 left of and above the other's centre (so it rises to y = 87). Each arrow is sampled at
 *   nine points along its length and must stay within 1.5 of today's line or curve, and end within 3° of its
 *   direction. The head arrow starts from the word `head` as if it were a node at (26, 150), except that a curved
 *   head arrow is drawn as if from a node at (0, 150), so it starts at (18.4, 131.6), left of the word.
 * - `curr`'s triangle is centred 2.2 right of and 39 below the centre of the node it sits under, `prev`'s 3.1
 *   right and 39 below (their groups are placed by their whole box, and the labels differ in width); each
 *   triangle is 14 by 26, filled (prev's at fill-opacity 0.65) and stroked, with its label centred 27 below it.
 *
 * A shape counts as drawn when its fill or its stroke is painted (each judged on its own: none, opacity 0, a
 * colour whose alpha is 0, or a stroke of no width is unpainted), it has some size, and it shows: its own opacity
 * and that of every ancestor up to the document (shownStrength in drawing-geometry.ts) is above 0. Anything drawn
 * away from the spots above, at another size, at partial opacity, without its fill or stroke, or in an unexpected
 * colour is marked in the described view, so it fails an equality; any other painted shape is listed as stray.
 */

/** The colour roles a node is drawn in, named after the canvas theme's tokens (client/src/visualiser/canvasThemes.ts). */
const NODE_ROLES: Record<'light' | 'dark', Record<string, string>> = {
  light: { plain: 'rgb(35, 34, 94)', accent: 'rgb(43, 101, 166)', danger: 'rgb(197, 58, 58)', fill: 'rgb(255, 255, 255)' },
  dark: { plain: 'rgb(236, 238, 255)', accent: 'rgb(91, 141, 184)', danger: 'rgb(255, 122, 122)', fill: 'rgb(27, 27, 66)' },
};

/** Each computed colour a node, its number or an arrow can be drawn in, mapped to its role. */
export const LIST_ROLES: Record<string, string> = Object.fromEntries(
  Object.values(NODE_ROLES).flatMap((palette) => Object.entries(palette).map(([role, colour]) => [colour, role])),
);

/** The fills each theme gives `curr`'s and `prev`'s triangles (canvasTheme.currFill and prevFill). */
const POINTER_FILLS: Record<string, string[]> = {
  curr: ['rgb(62, 124, 177)', 'rgb(91, 141, 184)'],
  prev: ['rgb(197, 58, 58)', 'rgb(255, 122, 122)'],
};

/** One node's arrow as drawn. */
export interface ListArrow {
  /** `straight`, or `curved` when its middle is more than 1 unit off the line between its ends. */
  kind: 'straight' | 'curved';
  /** The label of the node its tip lands on (see `ListView.nodes`), or null when it lands on none. */
  to: string | null;
  /** What is off about it compared with today's build, e.g. `start +3,0` or `opacity 0.50`; empty when nothing. */
  marks: string[];
}

/** One node as drawn: shown when its circle, its number or its arrow is drawn. */
export interface ListNode {
  /** The value its number shows, `?` when it has no number element. */
  value: string;
  /** Its value, with `#k` added when another drawn node has the same value (k counts from the left, from 1). */
  label: string;
  /** `row`, or `below` the row (where insert and prepend first draw a node). */
  row: 'row' | 'below';
  /** Its place on the row, or for a node below it the gap it is under. */
  place: number;
  /** Its circle's colour role (`plain`, `accent`, `danger`, or the raw colour). */
  colour: string;
  /** What else is off about the node compared with today's build (`label danger`, `no number`, `moved +3,0`, ...). */
  marks: string[];
  /** Its arrow, or null when the arrow is hidden. */
  arrow: ListArrow | null;
}

export interface ListPointer {
  name: 'curr' | 'prev';
  /** The row place it sits under. */
  place: number;
  marks: string[];
}

export interface ListView {
  /** The word `head`: null when it is hidden, else what is off about it. */
  headLabel: string[] | null;
  headArrow: ListArrow | null;
  /** Drawn nodes, left to right. */
  nodes: ListNode[];
  /** The visible pointers, `curr` first. */
  pointers: ListPointer[];
  /** Any other shape drawn on the canvas, described. Today's build draws none. */
  stray: string[];
}

/**
 * A view written out for assertions.
 *
 * - `head`: where the head arrow points, `→10` (straight) or `⌒20` (curved), or `hidden`; then any marks on the
 *   arrow and `[label ...]` for anything off about the word `head` itself.
 * - `row`: the nodes on the row by place, `·` for an empty place. A node is its value, with its colour role in
 *   brackets unless plain (`20[accent]`, `10[danger]`) and any other marks, then its arrow: `→30` straight to 30,
 *   `⌒40` curved over to 40, nothing when hidden, `→?` when its tip lands on no node. A value drawn twice is
 *   told apart as `20#1` and `20#2` in arrows and pointers.
 * - `below`: a node below the row as `gap <g>: <node>`, under the space before row place g; '' when none.
 * - `pointers`: `curr@<node>` and `prev@<node>` for the node each sits under (`curr@place 4` for an empty place),
 *   in that order, each left out when hidden.
 * - `stray`: any other shape drawn; '' in today's build.
 */
export interface DescribedList {
  head: string;
  row: string;
  below: string;
  pointers: string;
  stray: string;
}

const describeArrow = (arrow: ListArrow): string => `${arrow.kind === 'curved' ? '⌒' : '→'}${arrow.to ?? '?'}${arrow.marks.length ? `[${arrow.marks.join(' ')}]` : ''}`;

const describeNode = (node: ListNode): string => {
  const marks = [...(node.colour === 'plain' ? [] : [node.colour]), ...node.marks];
  return `${node.value}${marks.length ? `[${marks.join(' ')}]` : ''}${node.arrow ? describeArrow(node.arrow) : ''}`;
};

export const describeList = (view: ListView): DescribedList => {
  const row = view.nodes.filter((node) => node.row === 'row');
  const places = new Map<number, string[]>();
  for (const node of row) places.set(node.place, [...(places.get(node.place) ?? []), describeNode(node)]);
  const last = Math.max(-1, ...row.map((node) => node.place));
  const first = Math.min(0, ...row.map((node) => node.place));
  const cells: string[] = [];
  for (let place = first; place <= last; place += 1) cells.push(places.get(place)?.join('+') ?? '·');
  const headLabel = view.headLabel === null ? ['label hidden'] : view.headLabel.map((mark) => `label ${mark}`);
  return {
    head: `${view.headArrow ? describeArrow(view.headArrow) : 'hidden'}${headLabel.length ? ` [${headLabel.join(' ')}]` : ''}`,
    row: cells.join(' '),
    below: view.nodes
      .filter((node) => node.row === 'below')
      .map((node) => `gap ${node.place}: ${describeNode(node)}`)
      .join(' '),
    pointers: view.pointers.map((pointer) => `${pointer.name}@${view.nodes.find((node) => node.row === 'row' && node.place === pointer.place)?.label ?? `place ${pointer.place}`}${pointer.marks.length ? `[${pointer.marks.join(' ')}]` : ''}`).join(' '),
    stray: view.stray.join(' '),
  };
};

/** The in-page helpers readListView uses, passed in so its source can run inside the page on its own. */
interface ListHelpers {
  paintShows: typeof paintShows;
  strokeShows: typeof strokeShows;
  drawingBox: typeof drawingBox;
  shownStrength: typeof shownStrength;
  pointerFills: Record<string, string[]>;
  /** PAINTED_SHAPES. */
  shapes: string;
}

/** The shapes a drawing can paint, for the stray and on-screen checks: everything but groups and text runs. */
export const PAINTED_SHAPES = 'circle, ellipse, rect, line, polyline, polygon, path, text, image, use';

/** The source of a page function `(svg, roles) => ListView`, with readListView's helpers bound, for evaluate and stepToTheEnd. */
export const READ_LIST_SOURCE = `(svg, roles) => (${readListView.toString()})(svg, roles, { paintShows: ${paintShows.toString()}, strokeShows: ${strokeShows.toString()}, drawingBox: ${drawingBox.toString()}, shownStrength: ${shownStrength.toString()}, pointerFills: ${JSON.stringify(POINTER_FILLS)}, shapes: ${JSON.stringify(PAINTED_SHAPES)} })`;

/** Runs inside the page (through READ_LIST_SOURCE): the linked list drawing `svg` as a user sees it. */
function readListView(svg: SVGSVGElement, roles: Record<string, string>, helpers: ListHelpers): ListView {
  const { paintShows: fills, strokeShows: strokes, drawingBox: boxIn, shownStrength: strength, pointerFills, shapes: PAINTED } = helpers;
  type Point = { x: number; y: number };
  const RADIUS = 26;
  const BELOW = 150 + 102 * Math.sin(Math.PI / 3);
  const DIAGONAL = Math.SQRT1_2;
  const near = (a: number, b: number, by = 1) => Math.abs(a - b) <= by;
  const signed = (n: number) => {
    const rounded = Math.round(n) || 0;
    return `${rounded > 0 ? '+' : ''}${rounded}`;
  };
  const role = (colour: string) => roles[colour] ?? colour;
  const boxOf = (shape: Element) => boxIn(svg, shape as SVGGraphicsElement);
  // Painted: its fill or its stroke shows, each judged on its own.
  const painted = (el: Element) => fills(getComputedStyle(el)) || strokes(getComputedStyle(el));
  const sized = (shape: Element) => {
    const box = boxOf(shape);
    return box.right - box.left > 0 && box.bottom - box.top > 0;
  };
  const drawn = (shape: Element | null): shape is SVGGraphicsElement => !!shape && strength(shape) > 0 && painted(shape) && sized(shape);
  const fade = (value: number) => (near(value, 1, 0.02) ? [] : [`opacity ${value.toFixed(2)}`]);
  const paintMarks = (el: Element, fill: boolean, stroke: boolean) => {
    const style = getComputedStyle(el);
    return [
      ...(fills(style) === fill ? [] : [fill ? 'no fill' : `fill ${role(style.fill)}`]),
      ...(strokes(style) === stroke ? [] : [stroke ? 'no stroke' : `stroke ${role(style.stroke)}`]),
    ];
  };
  const matrixOf = (shape: SVGGraphicsElement) => svg.getScreenCTM()?.inverse().multiply(shape.getScreenCTM() ?? new DOMMatrix()) ?? new DOMMatrix();
  const used = new Set<Element>();

  // The size today's build draws `digits` in, measured from a hidden copy in the same font (cached once fonts load).
  const store = window as unknown as { listNumberSizes?: Record<string, { width: number; height: number }> };
  const numberSize = (digits: string) => {
    const cached = store.listNumberSizes?.[digits];
    if (cached) return cached;
    const ns = 'http://www.w3.org/2000/svg';
    const holder = document.createElementNS(ns, 'svg');
    holder.setAttribute('style', 'position: absolute; left: -10000px; top: 0; visibility: hidden');
    const text = document.createElementNS(ns, 'text');
    const size = digits.length <= 2 ? 24 : Math.min(24, Number((40 / (digits.length * 0.65)).toFixed(1)));
    for (const [name, value] of Object.entries({ x: '0', y: '0', 'dominant-baseline': 'middle', 'text-anchor': 'middle', 'font-family': "'Fredoka Variable', sans-serif", 'font-size': String(size), 'font-weight': '600' })) text.setAttribute(name, value);
    text.textContent = digits;
    holder.appendChild(text);
    document.body.appendChild(holder);
    const box = text.getBBox();
    holder.remove();
    const measured = { width: box.width, height: box.height };
    if (document.fonts.status === 'loaded') store.listNumberSizes = { ...store.listNumberSizes, [digits]: measured };
    return measured;
  };

  // Nodes: every circle with the arrow <path> before it and the number <text> after it.
  const raw = Array.from(svg.querySelectorAll(':scope > circle')).map((circle) => {
    const arrow = circle.previousElementSibling?.tagName === 'path' ? (circle.previousElementSibling as SVGPathElement) : null;
    const number = circle.nextElementSibling?.tagName === 'text' ? (circle.nextElementSibling as SVGTextElement) : null;
    const box = boxOf(circle);
    const circleShows = strength(circle) > 0 && painted(circle) && box.right - box.left > 0;
    return { circle, arrow, number: drawn(number) ? number : null, box, circleShows, numberElement: number };
  });
  const arrowShows = (path: SVGPathElement | null): path is SVGPathElement => !!path && strength(path) > 0 && painted(path) && path.getTotalLength() > 0;
  const shown = raw.filter((node) => node.circleShows || node.number || arrowShows(node.arrow));
  const placed = shown.map((node) => {
    const below = Math.abs(node.box.cy - BELOW) < Math.abs(node.box.cy - 150);
    const place = Math.round((node.box.cx - (below ? 78 : 128)) / 102);
    return { ...node, below, place, spot: { x: (below ? 78 : 128) + 102 * place, y: below ? BELOW : 150 } };
  });
  placed.sort((a, b) => a.box.cx - b.box.cx || a.box.cy - b.box.cy);
  const values = placed.map((node) => node.numberElement?.textContent?.trim() || '?');
  const labels = values.map((value, index) => (values.filter((other) => other === value).length > 1 ? `${value}#${values.slice(0, index + 1).filter((other) => other === value).length}` : value));
  const centres = placed.flatMap((node, index) => (node.circleShows ? [{ label: labels[index], x: node.box.cx, y: node.box.cy }] : []));

  // The arrowhead of `path` in its own units: where its tip is from the path's end when the path runs along +x,
  // and what is off about it. Null when no painted marker is drawn at the path's end.
  const arrowhead = (path: SVGPathElement): { tip: Point; marks: string[] } | null => {
    const id = /url\(["']?[^#"')]*#([^"')]+)["']?\)/.exec(getComputedStyle(path).markerEnd)?.[1];
    const marker = id ? document.getElementById(id) : null;
    if (!marker || marker.tagName !== 'marker') return null;
    const content = Array.from(marker.querySelectorAll<SVGGraphicsElement>(PAINTED)).filter((shape) => strength(shape) > 0 && painted(shape));
    if (!content.length) return null;
    const m = marker as unknown as SVGMarkerElement;
    const [w, h] = [m.markerWidth.baseVal.value, m.markerHeight.baseVal.value];
    const vb = m.viewBox.baseVal;
    const scale = vb && vb.width > 0 && vb.height > 0 ? Math.min(w / vb.width, h / vb.height) : 1;
    const origin = vb && vb.width > 0 ? { x: vb.x, y: vb.y } : { x: 0, y: 0 };
    const shift = vb && vb.width > 0 ? { x: (w - vb.width * scale) / 2, y: (h - vb.height * scale) / 2 } : { x: 0, y: 0 };
    const units = m.getAttribute('markerUnits') === 'userSpaceOnUse' ? 1 : parseFloat(getComputedStyle(path).strokeWidth) || 1;
    const toPath = (p: Point) => ({
      x: ((p.x - origin.x) * scale + shift.x - ((m.refX.baseVal.value - origin.x) * scale + shift.x)) * units,
      y: ((p.y - origin.y) * scale + shift.y - ((m.refY.baseVal.value - origin.y) * scale + shift.y)) * units,
    });
    const points: Point[] = content.flatMap((shape) => {
      const own = shape.transform.baseVal.consolidate()?.matrix ?? new DOMMatrix();
      const local: Point[] =
        shape instanceof SVGGeometryElement && shape.getTotalLength() > 0
          ? Array.from({ length: 65 }, (_, i) => shape.getPointAtLength((shape.getTotalLength() * i) / 64))
          : (() => {
              const b = shape.getBBox();
              return [{ x: b.x, y: b.y }, { x: b.x + b.width, y: b.y }, { x: b.x, y: b.y + b.height }, { x: b.x + b.width, y: b.y + b.height }];
            })();
      return local.map((p) => toPath(new DOMPoint(p.x, p.y).matrixTransform(own)));
    });
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const tip = points.reduce((best, p) => (p.x > best.x ? p : best));
    const marks: string[] = [];
    const [width, height] = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    if (!near(width, 15, 0.5) || !near(height, 15, 0.5)) marks.push(`arrowhead ${Math.round(width)}x${Math.round(height)}`);
    if (!near((Math.max(...ys) + Math.min(...ys)) / 2, 0, 0.5) || !near(tip.y, 0, 0.5)) marks.push(`arrowhead ${signed(tip.y)} off its line`);
    const style = getComputedStyle(content[0]);
    if (!fills(style)) marks.push('arrowhead unfilled');
    else if (role(style.fill) !== 'plain') marks.push(`arrowhead ${role(style.fill)}`);
    const shows = strength(content[0]) * (fills(style) ? Number(style.fillOpacity) : 1);
    marks.push(...fade(shows).map((mark) => `arrowhead ${mark}`));
    const orient = m.getAttribute('orient') ?? '0';
    if (orient !== 'auto' && orient !== 'auto-start-reverse') marks.push(`arrowhead orient ${orient}`);
    return { tip, marks };
  };

  // Today's quadratic from `a` through `c` to `b`, sampled by length: the point `fraction` of the way along it.
  const curveAt = (a: Point, c: Point, b: Point) => {
    const points = Array.from({ length: 201 }, (_, i) => {
      const t = i / 200;
      return { x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t ** 2 * b.x, y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t ** 2 * b.y };
    });
    const lengths = [0];
    for (let i = 1; i < points.length; i += 1) lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
    const total = lengths[lengths.length - 1];
    return (fraction: number): Point => {
      const want = fraction * total;
      const i = Math.max(1, lengths.findIndex((length) => length >= want));
      const part = (want - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
      return { x: points[i - 1].x + part * (points[i].x - points[i - 1].x), y: points[i - 1].y + part * (points[i].y - points[i - 1].y) };
    };
  };

  // `from` is the centre the arrow leaves when straight, `curvedFrom` the centre today's curve is drawn from.
  const readArrow = (path: SVGPathElement, from: Point, curvedFrom: Point): ListArrow => {
    const length = path.getTotalLength();
    const matrix = matrixOf(path);
    const local = (distance: number) => path.getPointAtLength(Math.max(0, Math.min(length, distance)));
    const map = (p: Point) => new DOMPoint(p.x, p.y).matrixTransform(matrix);
    const at = (distance: number) => map(local(distance));
    const [start, end, middle] = [at(0), at(length), at(length / 2)];
    const endLocal = local(length);
    const backLocal = local(length - Math.min(0.5, length / 2));
    const angle = Math.atan2(endLocal.y - backLocal.y, endLocal.x - backLocal.x);
    const head = arrowhead(path);
    const offset = head?.tip ?? { x: 7.5, y: 0 };
    const tip = map({ x: endLocal.x + offset.x * Math.cos(angle) - offset.y * Math.sin(angle), y: endLocal.y + offset.x * Math.sin(angle) + offset.y * Math.cos(angle) });
    const chord = Math.hypot(end.x - start.x, end.y - start.y) || 1;
    const offLine = Math.abs((end.x - start.x) * (middle.y - start.y) - (end.y - start.y) * (middle.x - start.x)) / chord;
    const kind = offLine > 1 ? ('curved' as const) : ('straight' as const);
    const target = centres.map((centre) => ({ centre, gap: Math.abs(Math.hypot(tip.x - centre.x, tip.y - centre.y) - RADIUS) })).sort((a, b) => a.gap - b.gap)[0];
    const reached = target && target.gap <= 6 ? target.centre : null;
    const marks: string[] = [];
    if (!reached) marks.push(`tip at ${Math.round(tip.x)},${Math.round(tip.y)}`);
    else if (target.gap > 1.5) marks.push(`tip ${signed(Math.hypot(tip.x - reached.x, tip.y - reached.y) - RADIUS)} from the circle`);
    if (reached) {
      // Today's line or curve to the node reached, compared at nine points along it and in its direction at the end.
      let along: (fraction: number) => Point;
      let direction: Point;
      if (kind === 'straight') {
        const span = Math.hypot(reached.x - from.x, reached.y - from.y) || 1;
        const [ux, uy] = [(reached.x - from.x) / span, (reached.y - from.y) / span];
        const [a, b] = [
          { x: from.x + RADIUS * ux, y: from.y + RADIUS * uy },
          { x: reached.x - (RADIUS + 7.5) * ux, y: reached.y - (RADIUS + 7.5) * uy },
        ];
        along = (fraction) => ({ x: a.x + fraction * (b.x - a.x), y: a.y + fraction * (b.y - a.y) });
        direction = { x: ux, y: uy };
      } else {
        const a = { x: curvedFrom.x + RADIUS * DIAGONAL, y: curvedFrom.y - RADIUS * DIAGONAL };
        const control = { x: (curvedFrom.x + RADIUS + reached.x - RADIUS - 7.5) / 2 + 15 / 4, y: 45 };
        const b = { x: reached.x - (RADIUS + 7.5) * DIAGONAL, y: reached.y - (RADIUS + 7.5) * DIAGONAL };
        along = curveAt(a, control, b);
        const span = Math.hypot(b.x - control.x, b.y - control.y) || 1;
        direction = { x: (b.x - control.x) / span, y: (b.y - control.y) / span };
      }
      const want = along(0);
      if (!near(start.x, want.x, 1.5) || !near(start.y, want.y, 1.5)) marks.push(`start ${signed(start.x - want.x)},${signed(start.y - want.y)}`);
      const worst = [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1]
        .map((fraction) => {
          const [got, expected] = [at(length * fraction), along(fraction)];
          return { fraction, off: Math.hypot(got.x - expected.x, got.y - expected.y) };
        })
        .sort((a, b) => b.off - a.off)[0];
      if (worst.off > 1.5) marks.push(`${Math.round(worst.off)} off today's ${kind === 'straight' ? 'line' : 'curve'} ${Math.round(worst.fraction * 100)}% along`);
      const back = at(length - Math.min(0.5, length / 2));
      const turn = (Math.atan2(end.y - back.y, end.x - back.x) - Math.atan2(direction.y, direction.x)) * (180 / Math.PI);
      const turned = ((turn + 540) % 360) - 180;
      if (Math.abs(turned) > 3) marks.push(`ends turned ${signed(turned)}°`);
    } else if (!near(Math.hypot(start.x - from.x, start.y - from.y), RADIUS, 1.5)) {
      marks.push(`start ${signed(start.x - from.x)},${signed(start.y - from.y)} from its node's centre`);
    }
    const style = getComputedStyle(path);
    marks.push(...paintMarks(path, false, true));
    if (strokes(style) && role(style.stroke) !== 'plain') marks.push(`colour ${role(style.stroke)}`);
    if (strokes(style) && !near(parseFloat(style.strokeWidth), 2, 0.1)) marks.push(`stroke ${style.strokeWidth}`);
    if (!near(Number(style.strokeOpacity), 1, 0.02)) marks.push(`stroke-opacity ${style.strokeOpacity}`);
    marks.push(...fade(strength(path)));
    if (!head) marks.push('no arrowhead');
    else marks.push(...head.marks);
    used.add(path);
    return { kind, to: reached?.label ?? null, marks };
  };

  const nodes: ListNode[] = placed.map((node, index) => {
    const style = getComputedStyle(node.circle);
    const marks: string[] = [];
    const numberStyle = node.number ? getComputedStyle(node.number) : null;
    if (numberStyle && fills(numberStyle) && role(numberStyle.fill) !== role(style.stroke)) marks.push(`label ${role(numberStyle.fill)}`);
    if (!node.circleShows) marks.push('no circle');
    else {
      used.add(node.circle);
      marks.push(...paintMarks(node.circle, true, true));
    }
    if (!node.number) marks.push('no number');
    if (!near(node.box.cx, node.spot.x) || !near(node.box.cy, node.spot.y)) marks.push(`moved ${signed(node.box.cx - node.spot.x)},${signed(node.box.cy - node.spot.y)}`);
    const width = node.box.right - node.box.left;
    const height = node.box.bottom - node.box.top;
    if (!near(width, 50) || !near(height, 50)) marks.push(`size ${Math.round(width)}x${Math.round(height)}`);
    if (fills(style) && role(style.fill) !== 'fill') marks.push(`fill ${role(style.fill)}`);
    if (strokes(style) && !near(parseFloat(style.strokeWidth), 2, 0.1)) marks.push(`stroke ${style.strokeWidth}`);
    if (!near(Number(style.fillOpacity), 1, 0.02) || !near(Number(style.strokeOpacity), 1, 0.02)) marks.push(`paint opacity ${style.fillOpacity}/${style.strokeOpacity}`);
    if (node.number && numberStyle) {
      used.add(node.number);
      marks.push(...paintMarks(node.number, true, false).map((mark) => `number ${mark}`));
      if (!near(Number(numberStyle.fillOpacity), 1, 0.02)) marks.push(`number fill-opacity ${numberStyle.fillOpacity}`);
      const box = boxOf(node.number);
      const want = numberSize(values[index]);
      if (!near(box.cx, node.box.cx, 1.5) || !near(box.cy, node.box.cy, 1.5)) marks.push(`number moved ${signed(box.cx - node.box.cx)},${signed(box.cy - node.box.cy)}`);
      if (!near(box.right - box.left, want.width, 1.5) || !near(box.bottom - box.top, want.height, 1.5)) {
        marks.push(`number ${Math.round(box.right - box.left)}x${Math.round(box.bottom - box.top)}, not ${Math.round(want.width)}x${Math.round(want.height)}`);
      }
    }
    const circleFade = node.circleShows ? strength(node.circle) : 1;
    const numberFade = node.number ? strength(node.number) : 1;
    if (!near(circleFade, 1, 0.02) || !near(numberFade, 1, 0.02)) marks.push(`opacity ${circleFade.toFixed(2)}/${numberFade.toFixed(2)}`);
    const centre = { x: node.box.cx, y: node.box.cy };
    const arrow = arrowShows(node.arrow) ? readArrow(node.arrow, centre, centre) : null;
    return { value: values[index], label: labels[index], row: node.below ? 'below' : 'row', place: node.place, colour: role(style.stroke), marks, arrow };
  });

  // The word `head` and the head arrow after it.
  const word = Array.from(svg.querySelectorAll(':scope > text')).find((text) => text.textContent?.trim() === 'head') ?? null;
  let headLabel: string[] | null = null;
  if (drawn(word)) {
    used.add(word);
    const box = boxOf(word);
    headLabel = [
      ...(near(box.cx, 26, 1.5) && near(box.cy, 148, 1.5) ? [] : [`moved ${signed(box.cx - 26)},${signed(box.cy - 148)}`]),
      ...paintMarks(word, true, false),
      ...(role(getComputedStyle(word).fill) === 'plain' ? [] : [`colour ${role(getComputedStyle(word).fill)}`]),
      ...fade(strength(word)),
    ];
  }
  const headPath = word?.nextElementSibling?.tagName === 'path' ? (word.nextElementSibling as SVGPathElement) : null;
  const headArrow = arrowShows(headPath) ? readArrow(headPath, { x: 26, y: 150 }, { x: 0, y: 150 }) : null;

  // curr and prev: a triangle and a label in a group.
  const pointers: ListPointer[] = [];
  for (const [name, id, dx, fillOpacity] of [['curr', 'current', 2.2, 1], ['prev', 'prev', 3.1, 0.65]] as const) {
    const group = svg.querySelector(`:scope > g#${id}`);
    const triangle = group?.querySelector('path') ?? null;
    const label = group?.querySelector('text') ?? null;
    if (!drawn(triangle) && !drawn(label)) continue;
    const marks: string[] = [];
    let place = 0;
    if (drawn(triangle)) {
      used.add(triangle);
      const box = boxOf(triangle);
      const style = getComputedStyle(triangle);
      place = Math.round((box.cx - dx - 128) / 102);
      const spot = { x: 128 + 102 * place + dx, y: 189 };
      if (!near(box.cx, spot.x) || !near(box.cy, spot.y)) marks.push(`moved ${signed(box.cx - spot.x)},${signed(box.cy - spot.y)}`);
      if (!near(box.right - box.left, 14) || !near(box.bottom - box.top, 26)) marks.push(`size ${Math.round(box.right - box.left)}x${Math.round(box.bottom - box.top)}`);
      marks.push(...paintMarks(triangle, true, true));
      if (fills(style) && !pointerFills[name].includes(style.fill)) marks.push(`colour ${style.fill}`);
      if (fills(style) && !near(Number(style.fillOpacity), fillOpacity, 0.02)) marks.push(`fill-opacity ${style.fillOpacity}`);
      marks.push(...fade(strength(triangle)));
      if (!drawn(label)) marks.push('no label');
      else {
        used.add(label);
        const text = boxOf(label);
        if (label.textContent?.trim() !== name) marks.push(`label "${label.textContent}"`);
        if (!near(text.cx, box.cx, 1.5) || !near(text.cy, box.cy + 27, 1.5)) marks.push(`label moved ${signed(text.cx - box.cx)},${signed(text.cy - box.cy - 27)}`);
        marks.push(...paintMarks(label, true, false).map((mark) => `label ${mark}`));
        marks.push(...fade(strength(label)).map((mark) => `label ${mark}`));
      }
    } else {
      used.add(label as Element);
      const text = boxOf(label as SVGGraphicsElement);
      place = Math.round((text.cx - dx - 128) / 102);
      marks.push('no triangle');
    }
    pointers.push({ name, place, marks });
  }

  // Any other painted shape, anywhere in the drawing outside its definitions (markers and the like).
  const stray = Array.from(svg.querySelectorAll(PAINTED))
    .filter((el) => !used.has(el) && !el.closest('defs, marker, clipPath, mask, pattern, symbol') && strength(el) > 0 && painted(el))
    .filter((el) => {
      const box = boxOf(el);
      return box.right - box.left > 0 || box.bottom - box.top > 0;
    })
    .map((el) => {
      const box = boxOf(el);
      return `${el.tagName}${el.textContent?.trim() ? ` "${el.textContent.trim()}"` : ''} at ${Math.round(box.cx)},${Math.round(box.cy)}`;
    });

  return { headLabel, headArrow, nodes, pointers, stray };
}
