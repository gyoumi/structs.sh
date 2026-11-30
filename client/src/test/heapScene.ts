import { Matrix, Point, SVG } from '@svgdotjs/svg.js';
import { afterEach, beforeAll, beforeEach } from 'vitest';
import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import type GenericGraphicalTreeNode from '@/visualiser-src/common/GenericGraphicalTreeNode';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { actualNodeDiameter } from '@/visualiser-src/common/constants';
import { getPointerStartEndCoordinates } from '@/visualiser-src/common/helpers';
import type GraphicalSortsElement from '@/visualiser-src/sorting-visualiser/data-structure/GraphicalSortsElement';
import { boxWidth, textCy } from '@/visualiser-src/sorting-visualiser/util/constants';
import { getBarHeight, getCx, getX, getY } from '@/visualiser-src/sorting-visualiser/util/helpers';
import { barsOffset, treeSlot } from '@/visualiser-src/heap-visualiser/util/layout';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { canvasElement, resetCanvases } from './hashTableVisualiser';

/**
 * Shared helpers for the heap visualiser tests (docs/heap.md step 2b). They read the drawing from
 * the DOM: circles, lines, rects and texts, with `[data-heap-edges]` and `[data-heap-bars]` the
 * only heap-specific attributes, and from the scene `drawHeap` returns.
 */

export const show = (value: unknown) => JSON.stringify(value);
export const ONE = [42];
export const SEVEN = [70, 50, 60, 10, 40, 30, 20];
export const FIFTEEN = [99, 90, 80, 70, 60, 50, 40, 30, 20, 10, 9, 8, 7, 6, 5];
export const THEMES = ['light', 'dark'] as const;
/** svg.js 3's default easing, '>' (defaults.timeline.ease), at linear progress f. */
export const defaultEase = (f: number) => Math.sin((f * Math.PI) / 2);
/** VisualiserController waits this long before each step's runners start. */
export const LEAD = 25;
/** Half the height (and width) assumed for a one- or two-character label around its anchor. */
export const TEXT_HALF = 8;
export const NODE_RADIUS = actualNodeDiameter / 2;

/** What `drawHeap` returns, as far as the tests need it. */
export interface SceneLike {
  readonly nodes: readonly GenericGraphicalTreeNode[];
  readonly bars: readonly GraphicalSortsElement[];
  readonly indexLabels: readonly unknown[];
}

/**
 * jsdom has no layout, so svg.js text moves (`cx`, `cy`) would read a zero box. This stands in a
 * zero-size box at a text's x/y anchor, which is where a middle-anchored, middle-baseline label
 * centres in a browser. Other elements get the zero box the other visualiser tests use.
 */
const stubLayout = () => {
  const proto = SVGElement.prototype as unknown as SVGGraphicsElement;
  proto.getBBox = function getBBox(this: Element) {
    if (this.tagName.toLowerCase() !== 'text')
      return { x: 0, y: 0, width: 0, height: 0 } as DOMRect;
    const x = Number(this.getAttribute('x') ?? 0);
    const y = Number(this.getAttribute('y') ?? 0);
    return { x, y, width: 0, height: 0 } as DOMRect;
  };
  proto.getCTM = () => null;
};

/** Text-aware layout stub, fresh canvases in the light theme before each test, default theme after. */
export const setUpHeapEnvironment = () => {
  beforeAll(stubLayout);
  beforeEach(() => {
    stubLayout();
    setCanvasTheme(canvasThemes.light);
    resetCanvases();
  });
  afterEach(() => setCanvasTheme());
};

export const all = (selector: string) => Array.from(canvasElement().querySelectorAll(selector));
export const num = (el: Element | null | undefined, name: string) =>
  el?.hasAttribute(name) ? Number(el.getAttribute(name)) : NaN;
export const round = (v: number) => Math.round(v * 100) / 100 + 0;
export const pt = (p: { x: number; y: number }) => `(${round(p.x)}, ${round(p.y)})`;

/** The DOM element behind an svg.js element (or the element itself). */
export const domOf = (x: unknown): Element =>
  x instanceof Element ? x : (x as { node: Element }).node;

/** A fill or stroke as lowercase text, from the style attribute first, then the attribute. */
export const paint = (el: Element | null | undefined, prop: 'fill' | 'stroke') => {
  if (!el) return '<missing element>';
  const style = (el.getAttribute('style') ?? '').match(
    new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`)
  );
  return (style?.[1] ?? el.getAttribute(prop) ?? '<none>').trim().toLowerCase();
};

const ownOpacity = (el: Element) => {
  const style = el.getAttribute('style') ?? '';
  if (/display\s*:\s*none/.test(style) || el.getAttribute('display') === 'none') return 0;
  const fromStyle = style.match(/(?:^|;)\s*opacity\s*:\s*([\d.e-]+)/)?.[1];
  const attr = el.getAttribute('opacity');
  return (fromStyle === undefined ? 1 : Number(fromStyle)) * (attr === null ? 1 : Number(attr));
};

/** The element's opacity times every ancestor's, up to the canvas. 0 when it isn't in the canvas. */
export const opacityOf = (el: Element | null | undefined) => {
  const canvas = canvasElement();
  if (!el || !canvas.contains(el)) return 0;
  let opacity = 1;
  for (let node: Element | null = el; node && node !== canvas; node = node.parentElement) {
    opacity *= ownOpacity(node);
  }
  return opacity;
};
export const isVisible = (el: Element | null | undefined) => opacityOf(el) >= 0.99;
export const isHidden = (el: Element | null | undefined) => opacityOf(el) <= 0.01;

/** (x, y) in an element's own coordinates, mapped through its own and its ancestors' transforms. */
export const pagePoint = (el: Element, x: number, y: number) => {
  const canvas = canvasElement();
  let p = new Point(x, y);
  for (let node: Element | null = el; node && node !== canvas; node = node.parentElement) {
    if (node.hasAttribute('transform')) p = p.transform(new Matrix(SVG(node)));
  }
  return { x: p.x, y: p.y };
};

export const circleCentre = (el: Element) => pagePoint(el, num(el, 'cx'), num(el, 'cy'));
export const textAnchor = (el: Element) => pagePoint(el, num(el, 'x'), num(el, 'y'));
export const lineEnds = (el: Element) => ({
  from: pagePoint(el, num(el, 'x1'), num(el, 'y1')),
  to: pagePoint(el, num(el, 'x2'), num(el, 'y2')),
});
export const lineText = (el: Element) => {
  const { from, to } = lineEnds(el);
  return `${pt(from)}->${pt(to)}`;
};
export const rectBox = (el: Element): DrawingBounds => {
  const p = pagePoint(el, num(el, 'x'), num(el, 'y'));
  return { x: p.x, y: p.y, width: num(el, 'width'), height: num(el, 'height') };
};

/** Where an edge from slot `parent` to slot `child` is drawn, as BST draws edges. */
export const edgeText = (parent: number, child: number) => {
  const [p, c] = [treeSlot(parent), treeSlot(child)];
  const [[x1, y1], [x2, y2]] = getPointerStartEndCoordinates(p.x, p.y, c.x, c.y);
  return `${pt({ x: x1, y: y1 })}->${pt({ x: x2, y: y2 })}`;
};

export const barsGroups = () => all('[data-heap-bars]');
export const edgesGroups = () => all('[data-heap-edges]');

/** The bars group's translation, or null when there isn't exactly one pure-translate group. */
export const barsGroupOffset = () => {
  const groups = barsGroups();
  if (groups.length !== 1) return null;
  const m = new Matrix(SVG(groups[0]));
  if (round(m.a) !== 1 || round(m.b) !== 0 || round(m.c) !== 0 || round(m.d) !== 1) return null;
  return { x: m.e, y: m.f };
};

/** The marker a line's `marker-end` points at, if it is in the canvas. */
export const markerOf = (line: Element) => {
  const id = /#([^)"'\s]+)/.exec(line.getAttribute('marker-end') ?? '')?.[1];
  return id ? canvasElement().querySelector(`marker[id="${id}"]`) : null;
};

const sameSets = (what: string, got: string[], want: string[]) => {
  const missing = want.filter((w) => !got.includes(w));
  const extra = got.filter((g) => !want.includes(g));
  const dupes = got.length !== new Set(got).size;
  if (missing.length === 0 && extra.length === 0 && !dupes) return [];
  return [`${what}: missing ${show(missing)}, unexpected ${show(extra)}, got ${show(got.sort())}`];
};

/**
 * Everything visible on the canvas, checked against a heap holding `items` in array order: one
 * circle and label per slot, exactly the parent-to-child edges (each with a visible arrowhead),
 * the bars group at `barsOffset(n)`, and each bar, value number and index label where sorting's
 * coordinates plus that offset put index i. Reads only the DOM, so it works at any time.
 */
export const drawingProblems = (items: readonly number[]): string[] => {
  const n = items.length;
  const groups = barsGroups();
  const inBars = (el: Element) => groups.some((g) => g.contains(el));
  const problems: string[] = [];
  const circles = all('circle')
    .filter(isVisible)
    .map((c) => pt(circleCentre(c)));
  problems.push(
    ...sameSets(
      'visible circle centres',
      circles,
      items.map((_, i) => pt(treeSlot(i)))
    )
  );
  const texts = all('text').filter(isVisible);
  const nodeLabels = texts
    .filter((t) => !inBars(t))
    .map((t) => `${t.textContent}@${pt(textAnchor(t))}`);
  problems.push(
    ...sameSets(
      'visible node labels (text@anchor)',
      nodeLabels,
      items.map((k, i) => `${k}@${pt(treeSlot(i))}`)
    )
  );
  const lines = all('line').filter(isVisible);
  const wantEdges = items.slice(1).map((_, j) => edgeText(Math.floor(j / 2), j + 1));
  problems.push(...sameSets('visible edges (from->to)', lines.map(lineText), wantEdges));
  lines.forEach((line) => {
    const marker = markerOf(line);
    if (!marker) problems.push(`edge ${lineText(line)} has no arrowhead marker in the canvas`);
    else if (ownOpacity(marker) < 0.99)
      problems.push(
        `edge ${lineText(line)}: its arrowhead marker has opacity ${ownOpacity(marker)}`
      );
  });
  if (n === 0) {
    const shown = all('rect').filter(isVisible).length + texts.filter(inBars).length;
    if (shown > 0) problems.push(`empty heap: ${shown} bars or bar labels still visible`);
    return problems;
  }
  const offset = barsGroupOffset();
  const want = barsOffset(n);
  if (!offset) {
    problems.push(
      `want exactly one [data-heap-bars] group with a translate, found ${groups.length}`
    );
    return problems;
  }
  if (pt(offset) !== pt(want))
    problems.push(`[data-heap-bars] translate ${pt(offset)}, want barsOffset(${n}) ${pt(want)}`);
  const at = (x: number, y: number) => pt({ x: x + want.x, y: y + want.y });
  const rects = all('rect')
    .filter(isVisible)
    .map((r) => {
      const box = rectBox(r);
      return `${pt(box)} h=${round(box.height)} inBars=${inBars(r)}`;
    });
  problems.push(
    ...sameSets(
      'visible bars (top-left h=height)',
      rects,
      items.map((k, i) => `${at(getX(i), getY(k))} h=${round(getBarHeight(k))} inBars=true`)
    )
  );
  const barTexts = texts.filter(inBars);
  const numbers = barTexts.filter((t) => round(num(t, 'y')) === textCy);
  problems.push(
    ...sameSets(
      `visible value numbers (text@anchor, y = textCy ${textCy} in the group)`,
      numbers.map((t) => `${t.textContent}@${pt(textAnchor(t))}`),
      items.map((k, i) => `${k}@${at(getCx(i), textCy)}`)
    )
  );
  const labels = barTexts.filter((t) => !numbers.includes(t));
  problems.push(
    ...sameSets(
      'visible index labels (text@x, centred on the bar)',
      labels.map((t) => `${t.textContent}@x=${round(textAnchor(t).x)}`),
      items.map((_, i) => `${i}@x=${round(getCx(i) + want.x)}`)
    )
  );
  labels.forEach((t) => {
    if (!(num(t, 'y') >= textCy + 2 * TEXT_HALF))
      problems.push(
        `index label "${t.textContent}" y ${num(t, 'y')} in the group: want under the value number (y >= textCy ${textCy} + ${2 * TEXT_HALF})`
      );
  });
  if (new Set(labels.map((t) => round(num(t, 'y')))).size > 1)
    problems.push(`index labels at different y: ${show(labels.map((t) => num(t, 'y')))}`);
  return problems;
};

/**
 * The scene's arrays against `items`: lengths, values, links, and each node, edge, bar and label
 * object being the visible one at index i. Node i holds the edges from slot i to its child slots:
 * visible when that slot holds a key, hidden otherwise, and never shown from slots 7..14.
 */
export const sceneProblems = (scene: SceneLike, items: readonly number[]): string[] => {
  const n = items.length;
  const problems: string[] = [];
  const lengths = [scene.nodes.length, scene.bars.length, scene.indexLabels.length];
  if (lengths.some((l) => l !== n))
    return [`scene nodes/bars/indexLabels lengths ${show(lengths)}, want ${n} each`];
  const groups = barsGroups();
  const edgeGroup = edgesGroups()[0];
  const offset = n > 0 ? barsOffset(n) : { x: 0, y: 0 };
  scene.nodes.forEach((node, i) => {
    const tag = `scene.nodes[${i}] (want key ${items[i]})`;
    const slot = treeSlot(i);
    if (node.value !== items[i]) problems.push(`${tag}: value ${node.value}`);
    if (pt(node) !== pt(slot)) problems.push(`${tag}: x/y ${pt(node)}, want treeSlot ${pt(slot)}`);
    const circle = domOf(node.nodeTarget);
    if (!isVisible(circle) || pt(circleCentre(circle)) !== pt(slot))
      problems.push(
        `${tag}: circle at ${pt(circleCentre(circle))} opacity ${opacityOf(circle)}, want visible at ${pt(slot)}`
      );
    const text = domOf(node.textTarget);
    if (!isVisible(text) || text.textContent !== String(items[i]))
      problems.push(`${tag}: label "${text.textContent}" opacity ${opacityOf(text)}`);
    (['left', 'right'] as const).forEach((side, s) => {
      const child = 2 * i + 1 + s;
      const want = child < n ? scene.nodes[child] : null;
      if (node[side] !== want)
        problems.push(`${tag}.${side} should be ${child < n ? `scene.nodes[${child}]` : 'null'}`);
      const line = domOf(side === 'left' ? node.leftLineTarget : node.rightLineTarget);
      const arrow = domOf(side === 'left' ? node.leftArrowTarget : node.rightArrowTarget);
      const where = `${tag} ${side} edge (slot ${i} -> ${child})`;
      if (!edgeGroup?.contains(line)) problems.push(`${where}: line not inside [data-heap-edges]`);
      if (markerOf(line) !== arrow)
        problems.push(`${where}: line's marker-end isn't this node's ${side}ArrowTarget`);
      if (child < n) {
        if (!isVisible(line)) problems.push(`${where}: opacity ${opacityOf(line)}, want visible`);
      } else if (!isHidden(line)) problems.push(`${where}: opacity ${opacityOf(line)}, want 0`);
      if (i < 7 && lineText(line) !== edgeText(i, child))
        problems.push(`${where}: plotted ${lineText(line)}, want ${edgeText(i, child)}`);
    });
  });
  scene.bars.forEach((bar, i) => {
    const tag = `scene.bars[${i}] (want key ${items[i]})`;
    const rect = domOf(bar.boxTarget);
    const number = domOf(bar.numberTarget);
    const wantTop = pt({ x: getX(i) + offset.x, y: getY(items[i]) + offset.y });
    if (bar.data.value !== items[i]) problems.push(`${tag}: value ${bar.data.value}`);
    if (!groups.some((g) => g.contains(rect)))
      problems.push(`${tag}: rect not in [data-heap-bars]`);
    if (!isVisible(rect) || pt(rectBox(rect)) !== wantTop)
      problems.push(
        `${tag}: rect at ${pt(rectBox(rect))} opacity ${opacityOf(rect)}, want visible at ${wantTop}`
      );
    const wantNumber = pt({ x: getCx(i) + offset.x, y: textCy + offset.y });
    if (!isVisible(number) || pt(textAnchor(number)) !== wantNumber)
      problems.push(
        `${tag}: value number at ${pt(textAnchor(number))} opacity ${opacityOf(number)}, want visible at ${wantNumber}`
      );
  });
  scene.indexLabels.forEach((label, i) => {
    const el = domOf(label);
    const x = round(textAnchor(el).x);
    if (!groups.some((g) => g.contains(el)))
      problems.push(`scene.indexLabels[${i}]: not in [data-heap-bars]`);
    if (el.textContent !== String(i) || !isVisible(el) || x !== round(getCx(i) + offset.x))
      problems.push(
        `scene.indexLabels[${i}]: "${el.textContent}" at x ${x} opacity ${opacityOf(el)}, want visible "${i}" at x ${round(getCx(i) + offset.x)}`
      );
  });
  return problems;
};

/** Both checks, for "after the sequence, everything is where the array says". */
export const restingProblems = (scene: SceneLike, items: readonly number[]) => [
  ...drawingProblems(items),
  ...sceneProblems(scene, items),
];

/** Edges behind every circle and text, every line in the one edges group. */
export const layeringProblems = (): string[] => {
  const groups = edgesGroups();
  if (groups.length !== 1)
    return [`want exactly one [data-heap-edges] group, found ${groups.length}`];
  const [edges] = groups;
  const problems = all('line')
    .filter((l) => !edges.contains(l))
    .map((l) => `line ${lineText(l)} is outside [data-heap-edges]`);
  all('circle, text').forEach((el) => {
    // eslint-disable-next-line no-bitwise
    const after = edges.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING;
    if (!after || edges.contains(el))
      problems.push(`<${el.tagName} "${el.textContent}"> is not drawn after [data-heap-edges]`);
  });
  return problems;
};

/** Box helpers for bounds checks. */
export const pointBox = (p: { x: number; y: number }, half = 0): DrawingBounds => ({
  x: p.x - half,
  y: p.y - half,
  width: 2 * half,
  height: 2 * half,
});
export const boxText = (b: DrawingBounds | null | undefined) =>
  b ? `{x ${round(b.x)}, y ${round(b.y)}, w ${round(b.width)}, h ${round(b.height)}}` : String(b);
export const contains = (outer: DrawingBounds | null | undefined, inner: DrawingBounds) =>
  !!outer &&
  inner.x >= outer.x - 0.5 &&
  inner.y >= outer.y - 0.5 &&
  inner.x + inner.width <= outer.x + outer.width + 0.5 &&
  inner.y + inner.height <= outer.y + outer.height + 0.5;

/** A bar of `key` at index i with the bars group at `offset`: its rect, number and label anchor boxes. */
export const barBoxes = (
  i: number,
  key: number,
  offset: { x: number; y: number },
  labelY: number
): Record<string, DrawingBounds> => ({
  [`bar ${i} (key ${key}) rect`]: {
    x: getX(i) + offset.x,
    y: getY(key) + offset.y,
    width: boxWidth,
    height: getBarHeight(key),
  },
  [`bar ${i} value number`]: pointBox({ x: getCx(i) + offset.x, y: textCy + offset.y }, TEXT_HALF),
  [`index label ${i}`]: pointBox({ x: getCx(i) + offset.x, y: labelY + offset.y }, TEXT_HALF),
});

export const outsideProblems = (
  what: string,
  outer: DrawingBounds | null | undefined,
  boxes: Record<string, DrawingBounds>
) =>
  Object.entries(boxes)
    .filter(([, box]) => !contains(outer, box))
    .map(([name, box]) => `${what} ${boxText(outer)} does not contain ${name} ${boxText(box)}`);

/** Each visible circle, line, rect and text on the canvas as a named page box. */
export const drawnBoxes = (): Record<string, DrawingBounds> => {
  const boxes: Record<string, DrawingBounds> = {};
  all('circle')
    .filter(isVisible)
    .forEach((c) => {
      boxes[`circle at ${pt(circleCentre(c))}`] = pointBox(circleCentre(c), NODE_RADIUS);
    });
  all('rect')
    .filter(isVisible)
    .forEach((r) => {
      boxes[`rect ${boxText(rectBox(r))}`] = rectBox(r);
    });
  all('text')
    .filter(isVisible)
    .forEach((t) => {
      boxes[`text "${t.textContent}" at ${pt(textAnchor(t))}`] = pointBox(textAnchor(t), TEXT_HALF);
    });
  all('line')
    .filter(isVisible)
    .forEach((l) => {
      const { from, to } = lineEnds(l);
      boxes[`edge ${lineText(l)}`] = {
        x: Math.min(from.x, to.x),
        y: Math.min(from.y, to.y),
        width: Math.abs(from.x - to.x),
        height: Math.abs(from.y - to.y),
      };
    });
  return boxes;
};

/** Index label y inside the bars group, read from the first index label drawn. */
export const labelY = (scene: SceneLike) =>
  scene.indexLabels.length ? num(domOf(scene.indexLabels[0]), 'y') : NaN;
