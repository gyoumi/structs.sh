import { drawingBox, paintShows, strokeShows } from './drawing-geometry';

/**
 * How the linked list visualiser's drawing (#visualiser-canvas) is read, and how a reading is written out for
 * assertions. Only this file knows how the drawing is built. Each node is a <path> (its arrow), then a <circle>,
 * then the <text> of its value. The word `head` is a <text> centred at (26, 148) in the drawing's own units,
 * followed by the head arrow's <path>. `curr` and `prev` are the groups #current and #prev: a triangle and its
 * label. All positions below were measured from today's build (dev at 8acafb3c):
 *
 * - A node on the row is centred at x = 128 + 102 × place, y = 150; its circle is 50 across (without the stroke)
 *   and its number is centred on it (to within 1.5) and 29 high. A node below the row, where insert and prepend
 *   first draw a node, is centred at x = 78 + 102 × gap, y = 238.3: gap g is under the space before place g.
 * - An arrow starts on its node's circle, 26 from the centre, and its tip (7.5 past the path's end, where the
 *   arrowhead is centred) lands 26 from the centre of the node it reaches. A straight arrow runs along the line
 *   between the two centres; a curved one leaves its node 45° up and to the right (18.4 right of and above the
 *   centre) and rises to y = 87 at its highest. The head arrow starts from the word `head` as if it were a node at
 *   (26, 150), except that a curved head arrow starts at (18.4, 131.6), left of the word.
 * - `curr`'s triangle is centred 2.2 right of and 39 below the centre of the node it sits under, `prev`'s 3.1
 *   right and 39 below (their groups are placed by their whole box, and the labels differ in width); each
 *   triangle is 14 by 26, with its label centred 27 below it.
 *
 * Shapes drawn at opacity 0 (their own or a group's), under display: none or visibility: hidden, with no fill
 * (a stroke for arrows), with fill- or stroke-opacity 0, or a colour whose alpha is 0, are hidden; so is a
 * number or label with no size and an arrow of no length. Anything drawn away from the spots above, at another
 * size, at partial opacity, or in an unexpected colour is marked in the described view, so it fails an equality.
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
  pointerFills: Record<string, string[]>;
}

/** The source of a page function `(svg, roles) => ListView`, with readListView's helpers bound, for evaluate and stepToTheEnd. */
export const READ_LIST_SOURCE = `(svg, roles) => (${readListView.toString()})(svg, roles, { paintShows: ${paintShows.toString()}, strokeShows: ${strokeShows.toString()}, drawingBox: ${drawingBox.toString()}, pointerFills: ${JSON.stringify(POINTER_FILLS)} })`;

/** Runs inside the page (through READ_LIST_SOURCE): the linked list drawing `svg` as a user sees it. */
function readListView(svg: SVGSVGElement, roles: Record<string, string>, helpers: ListHelpers): ListView {
  const { paintShows: fills, strokeShows: strokes, drawingBox: boxIn, pointerFills } = helpers;
  const RADIUS = 26;
  const BELOW = 150 + 102 * Math.sin(Math.PI / 3);
  const near = (a: number, b: number, by = 1) => Math.abs(a - b) <= by;
  const signed = (n: number) => {
    const rounded = Math.round(n) || 0;
    return `${rounded > 0 ? '+' : ''}${rounded}`;
  };
  const role = (colour: string) => roles[colour] ?? colour;
  // How strongly an element shows: the opacity of it and every group around it, 0 under display: none or visibility: hidden.
  const opacity = (element: Element) => {
    let value = 1;
    for (let el: Element | null = element; el && el !== svg.parentElement; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return 0;
      value *= Number(style.opacity);
    }
    return value;
  };
  const boxOf = (shape: Element) => boxIn(svg, shape as SVGGraphicsElement);
  const sized = (shape: Element) => {
    const box = boxOf(shape);
    return box.right - box.left > 0 && box.bottom - box.top > 0;
  };
  const filled = (shape: Element | null): shape is SVGGraphicsElement => !!shape && opacity(shape) > 0 && fills(getComputedStyle(shape)) && sized(shape);
  const fade = (value: number) => (near(value, 1, 0.02) ? [] : [`opacity ${value.toFixed(2)}`]);
  const toDrawing = (shape: SVGGraphicsElement) => {
    const matrix = svg.getScreenCTM()?.inverse().multiply(shape.getScreenCTM() ?? new DOMMatrix()) ?? new DOMMatrix();
    return (point: DOMPoint) => point.matrixTransform(matrix);
  };

  // Nodes: every circle with the arrow <path> before it and the number <text> after it.
  const accounted = new Set<Element>();
  const raw = Array.from(svg.querySelectorAll(':scope > circle')).map((circle) => {
    const arrow = circle.previousElementSibling?.tagName === 'path' ? (circle.previousElementSibling as SVGPathElement) : null;
    const number = circle.nextElementSibling?.tagName === 'text' ? (circle.nextElementSibling as SVGTextElement) : null;
    [circle, arrow, number].forEach((el) => el && accounted.add(el));
    const box = boxOf(circle);
    const circleShows = opacity(circle) > 0 && strokes(getComputedStyle(circle)) && box.right - box.left > 0;
    return { circle, arrow, number: filled(number) ? number : null, box, circleShows, numberElement: number };
  });
  const arrowShows = (path: SVGPathElement | null): path is SVGPathElement => !!path && opacity(path) > 0 && strokes(getComputedStyle(path)) && path.getTotalLength() > 0;
  const drawn = raw.filter((node) => node.circleShows || node.number || arrowShows(node.arrow));
  const placed = drawn.map((node) => {
    const below = Math.abs(node.box.cy - BELOW) < Math.abs(node.box.cy - 150);
    const place = Math.round((node.box.cx - (below ? 78 : 128)) / 102);
    return { ...node, below, place, spot: { x: (below ? 78 : 128) + 102 * place, y: below ? BELOW : 150 } };
  });
  placed.sort((a, b) => a.box.cx - b.box.cx || a.box.cy - b.box.cy);
  const values = placed.map((node) => node.numberElement?.textContent?.trim() || '?');
  const labels = values.map((value, index) => (values.filter((other) => other === value).length > 1 ? `${value}#${values.slice(0, index + 1).filter((other) => other === value).length}` : value));
  const centres = placed.flatMap((node, index) => (node.circleShows ? [{ label: labels[index], x: node.box.cx, y: node.box.cy }] : []));

  const readArrow = (path: SVGPathElement, from: { x: number; y: number }, curvedStart: { x: number; y: number }): ListArrow => {
    const length = path.getTotalLength();
    const map = toDrawing(path);
    const at = (distance: number) => map(path.getPointAtLength(Math.max(0, Math.min(length, distance))));
    const start = at(0);
    const end = at(length);
    const middle = at(length / 2);
    const back = at(length - 1);
    const dirLength = Math.hypot(end.x - back.x, end.y - back.y) || 1;
    const tip = { x: end.x + (7.5 * (end.x - back.x)) / dirLength, y: end.y + (7.5 * (end.y - back.y)) / dirLength };
    const chord = Math.hypot(end.x - start.x, end.y - start.y) || 1;
    const offLine = Math.abs((end.x - start.x) * (middle.y - start.y) - (end.y - start.y) * (middle.x - start.x)) / chord;
    const kind = offLine > 1 ? ('curved' as const) : ('straight' as const);
    const target = centres
      .map((centre) => ({ centre, gap: Math.abs(Math.hypot(tip.x - centre.x, tip.y - centre.y) - RADIUS) }))
      .sort((a, b) => a.gap - b.gap)[0];
    const reached = target && target.gap <= 6 ? target.centre : null;
    const marks: string[] = [];
    if (!reached) marks.push(`tip at ${Math.round(tip.x)},${Math.round(tip.y)}`);
    else if (target.gap > 1.5) marks.push(`tip ${signed(Math.hypot(tip.x - reached.x, tip.y - reached.y) - RADIUS)} from the circle`);
    if (kind === 'curved') {
      if (!near(start.x, curvedStart.x, 1.5) || !near(start.y, curvedStart.y, 1.5)) marks.push(`start ${signed(start.x - curvedStart.x)},${signed(start.y - curvedStart.y)}`);
      let peak = Infinity;
      for (let i = 0; i <= 40; i += 1) peak = Math.min(peak, at((length * i) / 40).y);
      if (!near(peak, 87, 1.5)) marks.push(`peak ${Math.round(peak)}`);
    } else if (reached) {
      // A straight arrow leaves its node towards the node it reaches, and ends on that line.
      const span = Math.hypot(reached.x - from.x, reached.y - from.y) || 1;
      const ux = (reached.x - from.x) / span;
      const uy = (reached.y - from.y) / span;
      const want = { x: from.x + RADIUS * ux, y: from.y + RADIUS * uy };
      if (!near(start.x, want.x, 1.5) || !near(start.y, want.y, 1.5)) marks.push(`start ${signed(start.x - want.x)},${signed(start.y - want.y)}`);
      const wantTip = { x: reached.x - RADIUS * ux, y: reached.y - RADIUS * uy };
      if (target.gap <= 1.5 && (!near(tip.x, wantTip.x, 1.5) || !near(tip.y, wantTip.y, 1.5))) marks.push(`tip ${signed(tip.x - wantTip.x)},${signed(tip.y - wantTip.y)}`);
    } else if (!near(Math.hypot(start.x - from.x, start.y - from.y), RADIUS, 1.5)) {
      marks.push(`start ${signed(start.x - from.x)},${signed(start.y - from.y)} from its node's centre`);
    }
    const style = getComputedStyle(path);
    if (role(style.stroke) !== 'plain') marks.push(`colour ${role(style.stroke)}`);
    if (!near(parseFloat(style.strokeWidth), 2, 0.1)) marks.push(`stroke ${style.strokeWidth}`);
    if (!near(Number(style.strokeOpacity), 1, 0.02)) marks.push(`stroke-opacity ${style.strokeOpacity}`);
    marks.push(...fade(opacity(path)));
    const markerId = /url\(["']?#([^"')]+)["']?\)/.exec(path.getAttribute('marker-end') ?? '')?.[1];
    const head = markerId ? document.getElementById(markerId)?.querySelector('path') : null;
    if (!head || !fills(getComputedStyle(head))) marks.push('no arrowhead');
    else if (role(getComputedStyle(head).fill) !== 'plain') marks.push(`arrowhead ${role(getComputedStyle(head).fill)}`);
    return { kind, to: reached?.label ?? null, marks };
  };

  const nodes: ListNode[] = placed.map((node, index) => {
    const style = getComputedStyle(node.circle);
    const marks: string[] = [];
    const numberStyle = node.number ? getComputedStyle(node.number) : null;
    if (numberStyle && role(numberStyle.fill) !== role(style.stroke)) marks.push(`label ${role(numberStyle.fill)}`);
    if (!node.circleShows) marks.push('no circle');
    if (!node.number) marks.push('no number');
    if (!near(node.box.cx, node.spot.x) || !near(node.box.cy, node.spot.y)) marks.push(`moved ${signed(node.box.cx - node.spot.x)},${signed(node.box.cy - node.spot.y)}`);
    const width = node.box.right - node.box.left;
    const height = node.box.bottom - node.box.top;
    if (!near(width, 50) || !near(height, 50)) marks.push(`size ${Math.round(width)}x${Math.round(height)}`);
    if (role(style.fill) !== 'fill') marks.push(`fill ${role(style.fill)}`);
    if (!near(parseFloat(style.strokeWidth), 2, 0.1)) marks.push(`stroke ${style.strokeWidth}`);
    if (!near(Number(style.fillOpacity), 1, 0.02) || !near(Number(style.strokeOpacity), 1, 0.02)) marks.push(`paint opacity ${style.fillOpacity}/${style.strokeOpacity}`);
    if (numberStyle && !near(Number(numberStyle.fillOpacity), 1, 0.02)) marks.push(`number fill-opacity ${numberStyle.fillOpacity}`);
    if (node.number) {
      const box = boxOf(node.number);
      if (!near(box.cx, node.box.cx, 1.5) || !near(box.cy, node.box.cy, 1.5)) marks.push(`number moved ${signed(box.cx - node.box.cx)},${signed(box.cy - node.box.cy)}`);
      if (!near(box.bottom - box.top, 29, 1.5)) marks.push(`number ${Math.round(box.bottom - box.top)} high`);
    }
    const circleFade = node.circleShows ? opacity(node.circle) : 1;
    const numberFade = node.number ? opacity(node.number) : 1;
    if (!near(circleFade, 1, 0.02) || !near(numberFade, 1, 0.02)) marks.push(`opacity ${circleFade.toFixed(2)}/${numberFade.toFixed(2)}`);
    const centre = { x: node.box.cx, y: node.box.cy };
    const arrow = arrowShows(node.arrow) ? readArrow(node.arrow, centre, { x: centre.x + 18.4, y: centre.y - 18.4 }) : null;
    return { value: values[index], label: labels[index], row: node.below ? 'below' : 'row', place: node.place, colour: role(style.stroke), marks, arrow };
  });

  // The word `head` and the head arrow after it.
  const word = Array.from(svg.querySelectorAll(':scope > text')).find((text) => text.textContent?.trim() === 'head') ?? null;
  if (word) accounted.add(word);
  let headLabel: string[] | null = null;
  if (filled(word)) {
    const box = boxOf(word);
    headLabel = [
      ...(near(box.cx, 26, 1.5) && near(box.cy, 148, 1.5) ? [] : [`moved ${signed(box.cx - 26)},${signed(box.cy - 148)}`]),
      ...(role(getComputedStyle(word).fill) === 'plain' ? [] : [`colour ${role(getComputedStyle(word).fill)}`]),
      ...fade(opacity(word)),
    ];
  }
  const headPath = word?.nextElementSibling?.tagName === 'path' ? (word.nextElementSibling as SVGPathElement) : null;
  if (headPath) accounted.add(headPath);
  const headArrow = arrowShows(headPath) ? readArrow(headPath, { x: 26, y: 150 }, { x: 18.4, y: 131.6 }) : null;

  // curr and prev: a triangle and a label in a group.
  const pointers: ListPointer[] = [];
  for (const [name, id, dx] of [['curr', 'current', 2.2], ['prev', 'prev', 3.1]] as const) {
    const group = svg.querySelector(`:scope > g#${id}`);
    if (group) accounted.add(group);
    const triangle = group?.querySelector('path') ?? null;
    const label = group?.querySelector('text') ?? null;
    if (!filled(triangle) && !filled(label)) continue;
    const marks: string[] = [];
    let place = 0;
    if (filled(triangle)) {
      const box = boxOf(triangle);
      place = Math.round((box.cx - dx - 128) / 102);
      const spot = { x: 128 + 102 * place + dx, y: 189 };
      if (!near(box.cx, spot.x) || !near(box.cy, spot.y)) marks.push(`moved ${signed(box.cx - spot.x)},${signed(box.cy - spot.y)}`);
      if (!near(box.right - box.left, 14) || !near(box.bottom - box.top, 26)) marks.push(`size ${Math.round(box.right - box.left)}x${Math.round(box.bottom - box.top)}`);
      if (!pointerFills[name].includes(getComputedStyle(triangle).fill)) marks.push(`colour ${getComputedStyle(triangle).fill}`);
      marks.push(...fade(opacity(triangle)));
      if (!filled(label)) marks.push('no label');
      else {
        const text = boxOf(label);
        if (label.textContent?.trim() !== name) marks.push(`label "${label.textContent}"`);
        if (!near(text.cx, box.cx, 1.5) || !near(text.cy, box.cy + 27, 1.5)) marks.push(`label moved ${signed(text.cx - box.cx)},${signed(text.cy - box.cy - 27)}`);
        marks.push(...fade(opacity(label)).map((mark) => `label ${mark}`));
      }
    } else {
      const text = boxOf(label as SVGGraphicsElement);
      place = Math.round((text.cx - dx - 128) / 102);
      marks.push('no triangle');
    }
    pointers.push({ name, place, marks });
  }

  // Anything else drawn on the canvas.
  const stray = Array.from(svg.querySelectorAll(':scope > circle, :scope > path, :scope > text, :scope > g, :scope > rect, :scope > line, :scope > polygon, :scope > ellipse'))
    .filter((el) => !accounted.has(el) && opacity(el) > 0 && (fills(getComputedStyle(el)) || strokes(getComputedStyle(el))) && sized(el))
    .map((el) => {
      const box = boxOf(el);
      return `${el.tagName}${el.textContent?.trim() ? ` "${el.textContent.trim()}"` : ''} at ${Math.round(box.cx)},${Math.round(box.cy)}`;
    });

  return { headLabel, headArrow, nodes, pointers, stray };
}
