import type { Locator } from '@playwright/test';

/**
 * Reads every shape the visual debugger's canvas draws, in the canvas's own units: the units of its
 * `<svg>`'s viewBox, so neither the window's size nor where the locked view is centred changes them.
 * debugger-picture.ts turns a read into what's drawn and where; tests go through DebuggerPictures.
 *
 * The canvas holds two layers (docs/structs-compiler.md, section 11):
 *
 * - The tree layer, a `<g>` right inside the `<svg>`, scaled by 2, whose first child is a `<defs>`. Its
 *   nodes are svg.js circles with their label in a `<text>` centred on them, its arrows are `<line>`s
 *   with a `marker-end`, and every other `<text>` in it is a pointer name, centred on its x with its
 *   baseline at its y.
 * - The list, drawn by Framer Motion: a node is a `<g>` holding a `<circle>` and its label's `<text>`,
 *   an arrow between nodes is a `<g>` holding only a `<line>`, and a pointer is a `<g>` holding a
 *   `<line>` that points up at its node and a `<text>` for each name.
 */

/** A shape's place in canvas units and how opaque it is, counting its ancestors and `display: none`. */
export type RawShape = { x: number; y: number; opacity: number };

export type RawNode = RawShape & { label: string };

/** An arrow from its start to the end its arrowhead is drawn at. */
export type RawLine = { x1: number; y1: number; x2: number; y2: number; opacity: number; arrowhead: boolean };

/**
 * A list pointer's arrow: whether it has an arrowhead, how opaque it is, its start (the end away from the node),
 * and the middle and width of the name's text, which is the `index`th (from 0) under the arrow.
 */
export type RawPointer = {
  arrowhead: boolean;
  opacity: number;
  x1: number;
  y1: number;
  textX: number;
  textY: number;
  textWidth: number;
  index: number;
};

/**
 * A pointer name. In the tree layer x, y is the middle of its baseline and `width` its width; in the
 * list it's the tip of the pointer's arrow, under the node it points at, and `pointer` is the arrow.
 */
export type RawName = RawShape & { name: string; width: number; pointer?: RawPointer };

export type RawLayer = { nodes: RawNode[]; lines: RawLine[]; names: RawName[] };

export type RawCanvas = { tree: RawLayer; list: RawLayer };

/** Runs in the page, on the canvas's `<svg>`. Self-contained, as Playwright sends its source. */
function readInPage(svgElement: Element): RawCanvas {
  const svg = svgElement as SVGSVGElement;
  const round = (n: number) => Math.round(n * 100) / 100;
  const toCanvas = svg.getScreenCTM()?.inverse() ?? new DOMMatrix();
  const matrixOf = (el: Element) => toCanvas.multiply((el as SVGGraphicsElement).getScreenCTM() ?? new DOMMatrix());
  const at = (el: Element, x: number, y: number) => {
    const point = new DOMPoint(x, y).matrixTransform(matrixOf(el));
    return { x: round(point.x), y: round(point.y) };
  };
  const number = (el: Element, attribute: string) => Number.parseFloat(el.getAttribute(attribute) ?? '0') || 0;
  const opacityOf = (el: Element) => {
    let opacity = 1;
    for (let up: Element | null = el; up && up !== svg; up = up.parentElement) {
      const style = getComputedStyle(up);
      opacity *= style.display === 'none' || style.visibility === 'hidden' ? 0 : Number(style.opacity);
    }
    return round(opacity);
  };
  const hasArrowhead = (line: Element) => {
    const id = /url\(["']?#([^"')]+)/.exec(line.getAttribute('marker-end') ?? '')?.[1];
    const marker = id ? document.getElementById(id) : null;
    return marker !== null && marker.tagName.toLowerCase() === 'marker' && marker.querySelector('path') !== null;
  };
  const lineOf = (line: Element): RawLine => {
    const start = at(line, number(line, 'x1'), number(line, 'y1'));
    const end = at(line, number(line, 'x2'), number(line, 'y2'));
    return { x1: start.x, y1: start.y, x2: end.x, y2: end.y, opacity: opacityOf(line), arrowhead: hasArrowhead(line) };
  };
  const drawn = (el: Element) => el.closest('defs') === null;

  const treeLayer = [...svg.children].find(
    (g) => g.tagName.toLowerCase() === 'g' && g.firstElementChild?.tagName.toLowerCase() === 'defs' && /scale\(2\)/.test(g.getAttribute('transform') ?? ''),
  );
  const inTree = (el: Element) => treeLayer !== undefined && treeLayer.contains(el);
  const tree: RawLayer = { nodes: [], lines: [], names: [] };
  const list: RawLayer = { nodes: [], lines: [], names: [] };

  const treeTexts = treeLayer ? [...treeLayer.querySelectorAll('text')].filter(drawn) : [];
  const labelTexts = new Set<Element>();
  for (const circle of treeLayer ? [...treeLayer.querySelectorAll('circle')].filter(drawn) : []) {
    const cx = number(circle, 'cx');
    const cy = number(circle, 'cy');
    const r = number(circle, 'r');
    const text = treeTexts.find((each) => {
      const box = (each as SVGGraphicsElement).getBBox();
      return !labelTexts.has(each) && Math.hypot(box.x + box.width / 2 - cx, box.y + box.height / 2 - cy) < r;
    });
    if (text) labelTexts.add(text);
    tree.nodes.push({ label: text?.textContent ?? '', ...at(circle, cx, cy), opacity: opacityOf(circle) });
  }
  for (const text of treeTexts.filter((each) => !labelTexts.has(each))) {
    const scale = matrixOf(text).a;
    tree.names.push({
      name: text.textContent ?? '',
      ...at(text, number(text, 'x'), number(text, 'y')),
      width: round((text as SVGGraphicsElement).getBBox().width * scale),
      opacity: opacityOf(text),
    });
  }
  if (treeLayer) tree.lines.push(...[...treeLayer.querySelectorAll('line')].filter(drawn).map(lineOf));

  for (const circle of [...svg.querySelectorAll('circle')].filter((el) => drawn(el) && !inTree(el))) {
    const label = circle.parentElement?.querySelector(':scope > text')?.textContent ?? '';
    list.nodes.push({ label, ...at(circle, number(circle, 'cx'), number(circle, 'cy')), opacity: opacityOf(circle) });
  }
  for (const line of [...svg.querySelectorAll('line')].filter((el) => drawn(el) && !inTree(el))) {
    const texts = [...(line.parentElement?.querySelectorAll(':scope > text') ?? [])];
    if (texts.length === 0) {
      list.lines.push(lineOf(line));
      continue;
    }
    const { x1, y1, x2: x, y2: y, opacity, arrowhead } = lineOf(line);
    texts.forEach((text, index) => {
      const box = (text as SVGGraphicsElement).getBBox();
      const middle = at(text, box.x + box.width / 2, box.y + box.height / 2);
      const textWidth = round(box.width * matrixOf(text).a);
      const pointer = { arrowhead, opacity, x1, y1, textX: middle.x, textY: middle.y, textWidth, index };
      list.names.push({ name: (text.textContent ?? '').replace(/,$/, ''), x, y, width: 0, opacity: opacityOf(text), pointer });
    });
  }
  return { tree, list };
}

/** Every shape on the debugger's canvas now, in canvas units. */
export const readCanvas = (visualiser: Locator): Promise<RawCanvas> => visualiser.locator('svg').first().evaluate(readInPage);

/** The in-page reader's source, for reading the canvas inside the page at every animation frame. */
export const READ_CANVAS_SOURCE = readInPage.toString();
