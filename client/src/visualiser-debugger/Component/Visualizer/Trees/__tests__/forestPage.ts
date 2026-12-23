import { afterEach, beforeAll, beforeEach } from 'vitest';
import { canvasTheme, setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import {
  type CanvasTarget,
  namedCanvasTarget,
  withCanvasTarget,
} from '@/visualiser-src/common/canvasTarget';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { layoutBox } from '@/test/svgLayout';
import type { DrawnTrees } from '../drawTrees';
import { GraphicalForest } from '../GraphicalForest';

// Helpers for GraphicalForest's tests (docs/structs-compiler.md, section 11,
// "Motion between steps"). Two canvases are built as TreeLayer builds one: a
// <g> at scale 2, first in its <svg>, starting with an empty <defs>, then a
// list pointer's <defs> after it. MAIN plays every step with show() and
// finish(); REDRAWN shows the same step and redraws it from nothing. What's
// visible on each is written as text, and compared with each other and with
// the section's rules.

export const MAIN = namedCanvasTarget('main');
export const REDRAWN = namedCanvasTarget('redrawn');

/** Every name is 9 wide a character, as getBBox gives it here. */
export const CHAR_WIDTH = 9;

const bare = (selector: string) => selector.replace(/^#/, '');

const stage = (t: CanvasTarget) =>
  `<div id="${t.container}"><svg id="${t.container}-svg"><g id="${bare(t.canvas)}" transform="scale(2)"><defs></defs></g>` +
  `<defs id="${t.container}-list-defs"><marker id="${t.container}-list-arrow"><path d="M 0 0"></path></marker></defs></svg></div>` +
  `<svg id="${bare(t.code)}"></svg><div id="${t.codeContainer}"></div>`;

/** A text's box: CHAR_WIDTH a character, from its x by its text-anchor, at its y. */
const textBox = (el: Element) => {
  const text = el.closest('text') ?? el;
  const width = CHAR_WIDTH * (el.textContent ?? '').length;
  const anchor = text.getAttribute('text-anchor') ?? 'start';
  const shift = { middle: width / 2, end: width }[anchor] ?? 0;
  return {
    x: Number(text.getAttribute('x') ?? 0) - shift,
    y: Number(text.getAttribute('y') ?? 0),
    width,
    height: 0,
  };
};

/** Fresh canvases each test, the light theme, and getBBox from each shape's geometry. */
export const setUpForestStages = () => {
  beforeAll(() => {
    (SVGElement.prototype as unknown as SVGGraphicsElement).getBBox = function getBBox(
      this: SVGElement
    ) {
      const tag = this.tagName.toLowerCase();
      return (tag === 'text' || tag === 'tspan' ? textBox(this) : layoutBox(this)) as DOMRect;
    };
  });
  beforeEach(() => {
    document.body.innerHTML = stage(MAIN) + stage(REDRAWN);
    setCanvasTheme(canvasThemes.light);
  });
  afterEach(() => setCanvasTheme());
};

export const newForest = (target: CanvasTarget) =>
  withCanvasTarget(target, () => new GraphicalForest());

export const onStage = <T>(target: CanvasTarget, act: () => T) => withCanvasTarget(target, act);

// ------------------------------------------------------------- steps

/** A node: key, label, column, depth. x = 200 + 64 × column, y = 75 × depth. */
export type HandNode = [string, string, number, number];

/**
 * A step by hand: nodes, edges as 'A↙B' (A's left is B) or 'A↘B', and the
 * names on each node, first declared first.
 */
export const step = (
  nodes: HandNode[],
  edges = '',
  names: Record<string, string[]> = {}
): DrawnTrees => ({
  nodes: nodes.map(([key, label, column, depth]) => ({
    key,
    label,
    x: 200 + 64 * column,
    y: 75 * depth,
  })),
  edges: edges
    .split(' ')
    .filter(Boolean)
    .map((edge) => {
      const [from, to] = edge.split(/[↙↘]/);
      return { from, side: edge.includes('↙') ? ('left' as const) : ('right' as const), to };
    }),
  names: Object.entries(names).map(([key, each]) => ({ key, names: each })),
});

export const describeStep = (trees: DrawnTrees | undefined) => {
  if (trees === undefined) return 'undefined';
  const label = (key: string) => trees.nodes.find((n) => n.key === key)?.label ?? key;
  const nodes = trees.nodes
    .map(({ key, label: text, x, y }) => `${key}'${text}'@${x},${y}`)
    .join(' ');
  const edges = trees.edges
    .map(({ from, side, to }) => `${label(from)}${side === 'left' ? '↙' : '↘'}${label(to)}`)
    .join(' ');
  const names = trees.names
    .map(({ key, names: each }) => `${label(key)}: ${each.join(' ')}`)
    .join('; ');
  return `nodes ${nodes || '(none)'} | edges ${edges || '(none)'} | names ${names || '(none)'}`;
};

// ------------------------------------------------------------- reading the page

const round = (n: number) => Math.round(n * 10) / 10;
const colour = (value: string | null) => (value ?? 'none').toUpperCase();

/** How opaque an element is, with every ancestor up to the canvas. */
export const opacityOf = (el: Element) => {
  let opacity = 1;
  for (
    let at: Element | null = el;
    at && at.tagName.toLowerCase() !== 'svg';
    at = at.parentElement
  ) {
    const own = at.getAttribute('opacity') ?? (at as HTMLElement).style?.opacity;
    if (own !== null && own !== undefined && own !== '') opacity *= Number(own);
  }
  return opacity;
};

const canvasOf = (target: CanvasTarget) => {
  const canvas = document.querySelector(target.canvas);
  if (!canvas) throw new Error(`no canvas ${target.canvas}`);
  return canvas;
};

/** Where a text is: its centre x, by its text-anchor, and its y (a baseline, or a centre with dominant-baseline middle). */
export const textPlace = (el: Element) => {
  const box = textBox(el);
  const dy = Number(el.querySelector('tspan')?.getAttribute('dy') ?? 0);
  return { x: round(box.x + box.width / 2), y: round(box.y + dy) };
};

const markerFill = (line: Element) => {
  const id = /url\(#([^)]+)\)/.exec(line.getAttribute('marker-end') ?? '')?.[1];
  if (!id) return 'no arrowhead';
  const marker = document.getElementById(id);
  return marker ? `arrowhead ${colour(marker.getAttribute('fill'))}` : `arrowhead #${id} missing`;
};

const visible = (canvas: Element, tag: string) =>
  [...canvas.querySelectorAll(tag)].filter((el) => !el.closest('defs') && opacityOf(el) > 0.001);

/**
 * Everything visible on a canvas, one line each, sorted: circles, texts and
 * lines with their places, colours and opacity. A line with both ends at one
 * point (a node's link to itself, hidden behind it) is left out.
 */
export const visibleOn = (target: CanvasTarget): string[] => {
  const canvas = canvasOf(target);
  const circles = visible(canvas, 'circle').map(
    (c) =>
      `circle ${round(Number(c.getAttribute('cx')))},${round(Number(c.getAttribute('cy')))} r${c.getAttribute('r')} fill ${colour(c.getAttribute('fill'))} stroke ${colour(c.getAttribute('stroke'))} opacity ${round(opacityOf(c))}`
  );
  const texts = visible(canvas, 'text').map((t) => {
    const { x, y } = textPlace(t);
    return `text "${t.textContent}" ${x},${y} fill ${colour(t.getAttribute('fill'))} opacity ${round(opacityOf(t))}`;
  });
  const lines = visible(canvas, 'line')
    .map((l) => ['x1', 'y1', 'x2', 'y2'].map((a) => round(Number(l.getAttribute(a)))))
    .map((ends, i) => ({ ends, el: visible(canvas, 'line')[i] }))
    .filter(({ ends: [x1, y1, x2, y2] }) => Math.hypot(x2 - x1, y2 - y1) >= 1)
    .map(
      ({ ends: [x1, y1, x2, y2], el }) =>
        `line ${x1},${y1} → ${x2},${y2} stroke ${colour(el.getAttribute('stroke'))} ${markerFill(el)} opacity ${round(opacityOf(el))}`
    );
  return [...circles, ...texts, ...lines].sort();
};

/** How many circles are in the canvas, visible or not: a node that’s gone has left the page. */
export const circleCount = (target: CanvasTarget) =>
  canvasOf(target).querySelectorAll('circle').length;

// ------------------------------------------------------------- the rules

const RADIUS = 26;
const ARROW_END = 26 + 7.5;

/** Where each name is drawn by the rules: centred above, last at 34 above, 20 between, moved off an incoming edge. */
export const namePlaces = (trees: DrawnTrees) =>
  trees.names.flatMap(({ key, names }) => {
    const node = trees.nodes.find((n) => n.key === key);
    if (!node || names.length === 0) return [];
    const parent = trees.edges
      .filter(({ to, from }) => to === key && from !== key)
      .map(({ from }) => trees.nodes.find((n) => n.key === from)!)
      .find((p) => p && p.y === node.y - 75);
    const half = (CHAR_WIDTH * Math.max(...names.map((n) => n.length))) / 2;
    let centre = node.x;
    if (parent && half > 18) centre = parent.x > node.x ? node.x + 18 - half : node.x - 18 + half;
    return names.map((name, i) => ({
      name,
      x: round(centre),
      y: round(node.y - 34 - 20 * (names.length - 1 - i)),
    }));
  });

/** What must be visible once `trees` is drawn and still, in the current theme. */
export const byTheRules = (trees: DrawnTrees | undefined): string[] => {
  if (trees === undefined) return [];
  const at = (key: string) => trees.nodes.find((n) => n.key === key)!;
  const ink = colour(canvasTheme.ink);
  const circles = trees.nodes.map(
    ({ x, y }) =>
      `circle ${x},${y} r25 fill ${colour(canvasTheme.nodeFill)} stroke ${ink} opacity 1`
  );
  const labels = trees.nodes.map(
    ({ label, x, y }) => `text "${label}" ${x},${y} fill ${ink} opacity 1`
  );
  const names = namePlaces(trees).map(
    ({ name, x, y }) =>
      `text "${name}" ${x},${y} fill ${colour(canvasTheme.pointerLabelColor)} opacity 1`
  );
  const lines = trees.edges
    .filter(({ from, to }) => from !== to)
    .map(({ from, to }) => {
      const [a, b] = [at(from), at(to)];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const [ux, uy] = [(b.x - a.x) / length, (b.y - a.y) / length];
      const ends = [
        a.x + RADIUS * ux,
        a.y + RADIUS * uy,
        b.x - ARROW_END * ux,
        b.y - ARROW_END * uy,
      ].map(round);
      return `line ${ends[0]},${ends[1]} → ${ends[2]},${ends[3]} stroke ${ink} arrowhead ${ink} opacity 1`;
    });
  return [...circles, ...labels, ...names, ...lines].sort();
};

/** The lines in `actual` and not `expected`, and the other way round, for messages. */
export const difference = (actual: string[], expected: string[]) => ({
  unexpected: actual.filter((line) => !expected.includes(line)),
  missing: expected.filter((line) => !actual.includes(line)),
});

export const nextFrame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });
