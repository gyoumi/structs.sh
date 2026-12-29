import type { Locator } from '@playwright/test';

/**
 * Reads every shape the visual debugger's canvas draws, in the canvas's own units: the units of its
 * `<svg>`'s viewBox, so neither the window's size nor where the locked view is centred changes them.
 * debugger-picture.ts turns a read into what's drawn and where; tests go through DebuggerPictures.
 *
 * The canvas holds two SVG.js layers (docs/structs-compiler.md, sections 11 & 18), both scaled by 2:
 *
 * - `#debugger-trees-canvas`: nodes are circles with centred `<text>` labels, edges are `<line>`s
 *   with a `marker-end`, and every other `<text>` is a pointer name centred on its x with baseline y.
 * - `#debugger-lists-canvas`: nodes are circles with centred `<text>` labels, arrows are
 *   `<path class="path">` cubic Beziers with a `marker-end`, pointer markers are
 *   `<g data-pointer-marker="true">` triangles, and every other `<text>` is a pointer name.
 */

/** A shape's place in canvas units and how opaque it is, counting its ancestors and `display: none`. */
export type RawShape = { x: number; y: number; opacity: number };

/** `label` is "(no visible label)" for a circle with no text as visible as it is, which matches no value a test expects. */
export type RawNode = RawShape & { label: string };

/** An arrow from its start to the end its arrowhead is drawn at. */
export type RawLine = { x1: number; y1: number; x2: number; y2: number; opacity: number; arrowhead: boolean };

/** A list pointer marker triangle, recorded at its tip `(25, 1)` in canvas units. */
export type RawMarker = RawShape;

/** A pointer name: x, y is the middle of its baseline and `width` its width in canvas units. */
export type RawName = RawShape & { name: string; width: number };

export type RawLayer = { nodes: RawNode[]; lines: RawLine[]; markers: RawMarker[]; names: RawName[] };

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
  const hasArrowhead = (el: Element) => {
    const id = /url\(["']?#([^"')]+)/.exec(el.getAttribute('marker-end') ?? '')?.[1];
    const marker = id ? document.getElementById(id) : null;
    return marker !== null && marker.tagName.toLowerCase() === 'marker' && marker.querySelector('path') !== null;
  };
  const lineOf = (line: Element): RawLine => {
    const start = at(line, number(line, 'x1'), number(line, 'y1'));
    const end = at(line, number(line, 'x2'), number(line, 'y2'));
    return { x1: start.x, y1: start.y, x2: end.x, y2: end.y, opacity: opacityOf(line), arrowhead: hasArrowhead(line) };
  };
  const cubicLineOf = (path: Element): RawLine | null => {
    const nums = (path.getAttribute('d') ?? '').match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi)?.map(Number);
    if (!nums || nums.length < 8) return null;
    const start = at(path, nums[0], nums[1]);
    const end = at(path, nums[nums.length - 2], nums[nums.length - 1]);
    return { x1: start.x, y1: start.y, x2: end.x, y2: end.y, opacity: opacityOf(path), arrowhead: hasArrowhead(path) };
  };
  const drawn = (el: Element) => el.closest('defs') === null;

  const readNodesAndNames = (container: Element, target: RawLayer) => {
    const texts = [...container.querySelectorAll('text')].filter(drawn);
    const labelTexts = new Set<Element>();
    for (const circle of [...container.querySelectorAll('circle')].filter(drawn)) {
      const cx = number(circle, 'cx');
      const cy = number(circle, 'cy');
      const r = number(circle, 'r');
      const opacity = opacityOf(circle);
      // A freed node stays, see-through, where another may be drawn. A node's circle and text fade together,
      // so its label is the text in the circle that is as visible as it is.
      const fades = (each: Element) => Math.abs(opacityOf(each) - opacity);
      const [text] = texts
        .filter((each) => {
          const box = (each as SVGGraphicsElement).getBBox();
          return !labelTexts.has(each) && Math.hypot(box.x + box.width / 2 - cx, box.y + box.height / 2 - cy) < r && fades(each) <= 0.25;
        })
        .sort((a, b) => fades(a) - fades(b));
      if (text) labelTexts.add(text);
      target.nodes.push({ label: text?.textContent || '(no visible label)', ...at(circle, cx, cy), opacity });
    }
    for (const text of texts.filter((each) => !labelTexts.has(each))) {
      const scale = matrixOf(text).a;
      target.names.push({
        name: text.textContent ?? '',
        ...at(text, number(text, 'x'), number(text, 'y')),
        width: round((text as SVGGraphicsElement).getBBox().width * scale),
        opacity: opacityOf(text),
      });
    }
  };

  const treeLayer = svg.querySelector('#debugger-trees-canvas');
  const listLayer = svg.querySelector('#debugger-lists-canvas');
  const tree: RawLayer = { nodes: [], lines: [], markers: [], names: [] };
  const list: RawLayer = { nodes: [], lines: [], markers: [], names: [] };

  if (treeLayer) {
    readNodesAndNames(treeLayer, tree);
    tree.lines.push(...[...treeLayer.querySelectorAll('line')].filter(drawn).map(lineOf));
  }

  if (listLayer) {
    readNodesAndNames(listLayer, list);
    for (const path of [...listLayer.querySelectorAll('path.path')].filter(drawn)) {
      const line = cubicLineOf(path);
      if (line) list.lines.push(line);
    }
    for (const marker of [...listLayer.querySelectorAll('g[data-pointer-marker="true"]')].filter(drawn)) {
      list.markers.push({ ...at(marker, 25, 1), opacity: opacityOf(marker) });
    }
  }

  return { tree, list };
}

/** Every shape on the debugger's canvas now, in canvas units. */
export const readCanvas = (visualiser: Locator): Promise<RawCanvas> => visualiser.locator('svg').first().evaluate(readInPage);

/** The in-page reader's source, for reading the canvas inside the page at every animation frame. */
export const READ_CANVAS_SOURCE = readInPage.toString();
