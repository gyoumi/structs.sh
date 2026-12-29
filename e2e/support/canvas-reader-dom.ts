/**
 * Pure DOM reader for the visual debugger's SVG canvas (`#debugger-trees-canvas` and
 * `#debugger-lists-canvas`), in canvas viewBox units. Shared between Playwright e2e tests
 * (`canvas-reader.ts`) and Bombadil debugger extractors (`bombadil/debugger/`).
 */

export type RawPoint = { x: number; y: number };

/** Four cubic Bezier points `[p0, p1, p2, p3]` in canvas units. */
export type RawCurve = [RawPoint, RawPoint, RawPoint, RawPoint];

/** A shape's place in canvas units and how opaque it is, counting its ancestors and `display: none`. */
export type RawShape = { x: number; y: number; opacity: number };

/**
 * `label` is "(no visible label)" for a circle with no text as visible as it is, which matches no value
 * a test expects. `labelWidth` is the label's width in canvas units when fully visible, else `NaN`.
 */
export type RawNode = RawShape & { label: string; labelWidth: number };

/** An arrow from its start to the end its arrowhead is drawn at, with its cubic curve for list paths. */
export type RawLine = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  opacity: number;
  arrowhead: boolean;
  curve?: RawCurve;
};

/** A list pointer marker triangle, recorded at its tip `(25, 1)` in canvas units. */
export type RawMarker = RawShape;

/** A pointer name: x, y is the middle of its baseline and `width` its width in canvas units. */
export type RawName = RawShape & { name: string; width: number };

export type RawLayer = { nodes: RawNode[]; lines: RawLine[]; markers: RawMarker[]; names: RawName[] };

export type RawCanvas = { tree: RawLayer; list: RawLayer };

/** Runs in the page, on the canvas's `<svg>`. Self-contained, as Playwright also sends its source. */
export function readCanvasInPage(svgElement: Element): RawCanvas {
  const svg = svgElement as SVGSVGElement;
  const doc = svg.ownerDocument ?? document;
  const win = doc.defaultView ?? window;
  const round = (n: number) => Math.round(n * 100) / 100;
  const toCanvas = svg.getScreenCTM()?.inverse() ?? new DOMMatrix();
  const matrixOf = (el: Element) => toCanvas.multiply((el as SVGGraphicsElement).getScreenCTM() ?? new DOMMatrix());
  const at = (el: Element, x: number, y: number): RawPoint => {
    const point = new DOMPoint(x, y).matrixTransform(matrixOf(el));
    return { x: round(point.x), y: round(point.y) };
  };
  const number = (el: Element, attribute: string) => Number.parseFloat(el.getAttribute(attribute) ?? '0') || 0;
  const bboxOf = (el: Element) => {
    try {
      return (el as SVGGraphicsElement).getBBox();
    } catch {
      return { x: 0, y: 0, width: Number.NaN, height: Number.NaN };
    }
  };
  const opacityOf = (el: Element) => {
    let opacity = 1;
    for (let up: Element | null = el; up && up !== svg; up = up.parentElement) {
      const style = win.getComputedStyle(up);
      opacity *= style.display === 'none' || style.visibility === 'hidden' ? 0 : Number(style.opacity);
    }
    return round(opacity);
  };
  const hasArrowhead = (el: Element) => {
    const id = /url\(["']?#([^"')]+)/.exec(el.getAttribute('marker-end') ?? '')?.[1];
    const marker = id ? doc.getElementById(id) : null;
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
    const p0 = at(path, nums[0], nums[1]);
    const p1 = at(path, nums[nums.length - 6], nums[nums.length - 5]);
    const p2 = at(path, nums[nums.length - 4], nums[nums.length - 3]);
    const p3 = at(path, nums[nums.length - 2], nums[nums.length - 1]);
    return {
      x1: p0.x,
      y1: p0.y,
      x2: p3.x,
      y2: p3.y,
      opacity: opacityOf(path),
      arrowhead: hasArrowhead(path),
      curve: [p0, p1, p2, p3],
    };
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
          const box = bboxOf(each);
          return !labelTexts.has(each) && Math.hypot(box.x + box.width / 2 - cx, box.y + box.height / 2 - cy) < r && fades(each) <= 0.25;
        })
        .sort((a, b) => fades(a) - fades(b));
      if (text) labelTexts.add(text);
      const labelWidth = text && opacity >= 0.99 ? round(bboxOf(text).width * matrixOf(text).a) : Number.NaN;
      target.nodes.push({ label: text?.textContent || '(no visible label)', labelWidth, ...at(circle, cx, cy), opacity });
    }
    for (const text of texts.filter((each) => !labelTexts.has(each))) {
      const scale = matrixOf(text).a;
      target.names.push({
        name: text.textContent ?? '',
        ...at(text, number(text, 'x'), number(text, 'y')),
        width: round(bboxOf(text).width * scale),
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
