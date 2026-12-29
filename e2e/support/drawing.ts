import { expect, type Locator } from '@playwright/test';
import { readCanvas as readCanvasUnits } from './canvas-reader';
import { pictureOf } from './debugger-picture';

/** A pointer-name label and the value of the node it is drawn beside, or null if it is beside none. */
export type PointerLabel = { name: string; node: string | null };

/** One step's drawing: the highlighted line, every label, and the labels that are node values. */
export type DrawnStep = { line: number | null; labels: string[]; nodes: string[] };

/** A tree as drawn: its nodes with their centres on screen, its edges, and the names on its nodes. */
export type DrawnTree = {
  nodes: { label: string; x: number; y: number }[];
  /** "from→to" by the nodes' labels, sorted. */
  edges: string[];
  /** Edges drawn with no arrowhead, or whose arrowhead isn't in the page, as "from→to". */
  withoutArrowheads: string[];
  names: PointerLabel[];
  /** Each of the tree's names with its centre on screen, sorted by name. */
  namePlaces: { name: string; x: number; y: number }[];
};

/** A list node as drawn: its value and its centre on screen. */
export type DrawnListNode = { label: string; x: number; y: number };

/** The tree and the list as drawn at once. */
export type DrawnPicture = { tree: DrawnTree; list: DrawnListNode[] };

/** The colours a tree is drawn in, as #RRGGBB. */
export type TreeColours = { nodeFill: string; nodeStroke: string; label: string; edge: string; arrowhead: string; name: string };

/**
 * The values of the nodes drawn, the pairs drawn on each other, the values
 * wider than their circle, and the full values shown on hovering a small one.
 */
export type DrawnCircles = { nodes: string[]; touching: string[]; cutOff: string[]; onHover: string[] };

/** `text` is null for a circle with no visible label, and `title` for a node whose value is written in full at the usual size. */
type Circle = { opacity: number; text: string | null; title: string | null; textWidth: number; x: number; y: number; width: number };

type LabelWithOpacity = { text: string; opacity: number };
/** `tree` is whether it's in the tree layer; `width` is its box's, on screen. */
type LabelWithPlace = LabelWithOpacity & { x: number; y: number; width: number; tree: boolean };
type TreeLine = { x1: number; y1: number; x2: number; y2: number; opacity: number; arrowhead: boolean };
type CanvasRead = { labels: LabelWithPlace[]; lines: TreeLine[]; pxPerUnit: number | null };

/** How far apart, in pixels, two label centres can be and still count as one column. */
const SAME_COLUMN_PX = 4;

/**
 * The labels that are node values: a number, "??" for a node whose value
 * isn't set yet, or a char as C writes it ('a', '\n', '\''). The others are
 * pointer names ("list", "head, n").
 */
export const nodeValues = (labels: string[]): string[] =>
  labels.filter((label) => /^(-?\d+|\?\?|'([^'\\]|\\.)')$/.test(label));

/**
 * The tree layer (docs/structs-compiler.md, sections 11 & 18): `#debugger-trees-canvas`,
 * a `<g transform="scale(2)"><defs /></g>` child of the visualiser's `<svg>`.
 */
const IN_TREE_LAYER = `(el) => el.closest('#debugger-trees-canvas') !== null`;

/**
 * Reads what the visual debugger's visualiser has drawn. DebuggerPage uses it;
 * tests go through DebuggerPage.
 */
export class Drawing {
  constructor(private readonly visualiser: Locator) {}

  /** Labels drawn in the visualiser: node values and pointer names. */
  async labels(): Promise<string[]> {
    return this.visualiser.locator('svg text').allTextContents();
  }

  /**
   * The labels a user can see once the drawing has stopped changing. The
   * visualiser redraws a moment after a step and fades nodes in and out, and
   * a node it hides stays in the page at opacity 0, so this counts a label
   * only when it is at least half opaque. Settled means the same labels, at
   * the same opacity, in reads `stableMs` apart.
   */
  async settledVisibleLabels(stableMs = 500, timeoutMs = 10_000): Promise<string[]> {
    const settled = await this.settled(() => this.labelsWithOpacity(), stableMs, timeoutMs, 'changing', ' and opacities');
    return settled.filter(({ opacity }) => opacity >= 0.5).map(({ text }) => text);
  }

  /**
   * The pointer names drawn once the drawing has stopped moving, each with
   * the node it points at, sorted by name.
   *
   * A list draws a pointer as an arrow below its node with the name under it,
   * so a list's name belongs to the nearest list node above it in its column.
   * Labels whose centres are within SAME_COLUMN_PX share a column: one digit's
   * box can sit a pixel off another's. Names stacked for one node ("head,"
   * over "n") each count, without the comma.
   *
   * A tree draws its names above its node, stacked and centred on one line,
   * and moves a stack sideways off the edge coming in, until its widest name
   * reaches 18 of the tree's units past the node's centre (section 11). So
   * a tree's names with the same centre are one stack, and the stack belongs
   * to the nearest tree node below it whose centre is within that reach.
   */
  async settledPointerLabels(stableMs = 500, timeoutMs = 10_000): Promise<PointerLabel[]> {
    const raw = await this.settled(() => readCanvasUnits(this.visualiser), stableMs, timeoutMs, 'moving', '');
    const { drawn } = pictureOf(raw);
    return [...(drawn.tree?.names ?? []), ...(drawn.list?.names ?? [])]
      .map((entry) => {
        const sep = entry.indexOf(': ');
        const name = entry.slice(0, sep);
        const owner = entry.slice(sep + 2);
        return { name, node: owner === '(no node)' ? null : owner.replace(/#\d+$/, '') };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** The tree layer's nodes, edges and names once the drawing has stopped moving. */
  async settledTree(stableMs = 500, timeoutMs = 10_000): Promise<DrawnTree> {
    return Drawing.treeOf(await this.settled(() => this.readCanvas(), stableMs, timeoutMs, 'moving', ''));
  }

  /** The tree and the list from one read of the canvas once it has stopped moving. */
  async settledPicture(stableMs = 500, timeoutMs = 10_000): Promise<DrawnPicture> {
    const read = await this.settled(() => this.readCanvas(), stableMs, timeoutMs, 'moving', '');
    return { tree: Drawing.treeOf(read), list: Drawing.listOf(read) };
  }

  /** The tree layer's nodes, edges and names in a read of the canvas. */
  private static treeOf(read: CanvasRead): DrawnTree {
    const nodes = read.labels.filter((label) => label.tree && label.opacity >= 0.5 && nodeValues([label.text]).length === 1);
    const nearest = (x: number, y: number) =>
      [...nodes].sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0]?.text ?? '(no node)';
    const edges = read.lines
      .filter(({ opacity, x1, y1, x2, y2 }) => opacity >= 0.5 && Math.hypot(x2 - x1, y2 - y1) >= 1)
      .map((line) => ({ edge: `${nearest(line.x1, line.y1)}→${nearest(line.x2, line.y2)}`, arrowhead: line.arrowhead }));
    return {
      nodes: nodes.map(({ text, x, y }) => ({ label: text, x, y })).sort((a, b) => a.x - b.x || a.y - b.y),
      edges: edges.map(({ edge }) => edge).sort(),
      withoutArrowheads: edges.filter(({ arrowhead }) => !arrowhead).map(({ edge }) => edge).sort(),
      names: Drawing.namesOf(read).filter(({ name }) =>
        read.labels.some((label) => label.tree && label.text.replace(/,$/, '') === name),
      ),
      namePlaces: read.labels
        .filter((label) => label.tree && label.opacity >= 0.5 && nodeValues([label.text]).length === 0)
        .filter(({ text }) => text.trim() !== '')
        .map(({ text, x, y }) => ({ name: text, x, y }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  /** The list's node values with their centres on screen, once settled: node values outside the tree layer. */
  async settledListNodes(stableMs = 500, timeoutMs = 10_000): Promise<DrawnListNode[]> {
    return Drawing.listOf(await this.settled(() => this.readCanvas(), stableMs, timeoutMs, 'moving', ''));
  }

  /** The list's node values with their centres on screen in a read of the canvas. */
  private static listOf(read: CanvasRead): DrawnListNode[] {
    return read.labels
      .filter((label) => !label.tree && label.opacity >= 0.5 && nodeValues([label.text]).length === 1)
      .map(({ text, x, y }) => ({ label: text, x, y }))
      .sort((a, b) => a.x - b.x || a.y - b.y);
  }

  /** The colours of the tree layer's first visible node, label, edge, arrowhead and name, as #RRGGBB. */
  async treeColours(): Promise<TreeColours> {
    return this.visualiser.locator('svg').first().evaluate((svg, inTreeLayerSource) => {
      const inTreeLayer = new Function(`return ${inTreeLayerSource}`)() as (el: Element) => boolean;
      const hex = (rgb: string) => {
        if (/^#[0-9a-f]{6}$/i.test(rgb.trim())) return rgb.trim().toUpperCase();
        const parts = rgb.match(/\d+(\.\d+)?/g)?.slice(0, 3).map(Number) ?? [];
        return parts.length === 3 ? `#${parts.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('').toUpperCase()}` : `(${rgb})`;
      };
      const shown = (el: Element) => Number(getComputedStyle(el).opacity) > 0.5 && !el.closest('defs');
      const first = (tag: string, pick: (el: Element) => boolean = () => true) =>
        [...svg.querySelectorAll(tag)].find((el) => inTreeLayer(el) && shown(el) && pick(el));
      const values = /^(-?\d+|\?\?|'([^'\\]|\\.)')$/;
      const circle = first('circle');
      const label = first('text', (el) => values.test(el.textContent ?? ''));
      const name = first('text', (el) => !values.test(el.textContent ?? '') && (el.textContent ?? '').trim() !== '');
      const line = first('line');
      const id = /url\(["']?#([^"')]+)/.exec(line?.getAttribute('marker-end') ?? '')?.[1];
      const marker = id ? document.getElementById(id) : null;
      const style = (el: Element | null | undefined, property: 'fill' | 'stroke') => (el ? hex(getComputedStyle(el)[property]) : '(none drawn)');
      return {
        nodeFill: style(circle, 'fill'),
        nodeStroke: style(circle, 'stroke'),
        label: style(label, 'fill'),
        edge: style(line, 'stroke'),
        arrowhead: marker ? hex(marker.getAttribute('fill') ?? getComputedStyle(marker).fill) : '(none drawn)',
        name: style(name, 'fill'),
      };
    }, IN_TREE_LAYER);
  }

  /** The font families the tree layer's texts are drawn in, and whether a face of each is loaded. */
  async treeFonts(): Promise<{ family: string; loaded: boolean }[]> {
    return this.visualiser.locator('svg').first().evaluate((svg, inTreeLayerSource) => {
      const inTreeLayer = new Function(`return ${inTreeLayerSource}`)() as (el: Element) => boolean;
      const families = new Set(
        [...svg.querySelectorAll('text')]
          .filter(inTreeLayer)
          .map((el) => getComputedStyle(el).fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '')),
      );
      const faces = [...(document.fonts as unknown as Iterable<FontFace>)];
      return [...families].sort().map((family) => ({
        family,
        loaded: faces.some((face) => face.family.replace(/^["']|["']$/g, '') === family && face.status === 'loaded'),
      }));
    }, IN_TREE_LAYER);
  }

  /** Tree pointer names from a read of the canvas, each with its node. */
  private static namesOf(read: CanvasRead): PointerLabel[] {
    const visible = read.labels.filter(({ opacity }) => opacity >= 0.5);
    const isNode = (text: string) => nodeValues([text]).length === 1;
    const treeNodes = visible.filter(({ text, tree }) => isNode(text) && tree);
    const unit = read.pxPerUnit ?? 1;
    const names = visible.filter(({ text, tree }) => tree && !isNode(text) && text.trim() !== '');
    const stackOf = (label: LabelWithPlace) =>
      names.filter((other) => Math.abs(other.x - label.x) <= SAME_COLUMN_PX);
    return names
      .map((label) => {
        const stack = stackOf(label);
        const widest = Math.max(...stack.map(({ width }) => width));
        const lowest = Math.max(...stack.map(({ y }) => y));
        const reach = Math.max(0, widest / 2 - 18 * unit) + SAME_COLUMN_PX;
        const owner = treeNodes
          .filter((node) => node.y > lowest && Math.abs(node.x - label.x) <= reach)
          .sort((a, b) => a.y - b.y)[0];
        return { name: label.text.replace(/,$/, ''), node: owner?.text ?? null };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * The fully visible nodes once the drawing has stopped moving, sorted by
   * value, the pairs whose circles touch, as "3 and 8", and the values wider
   * than their circle, whose ends can't be seen. Check `nodes` too: a node left
   * faded is in none of them. Fails if a fully visible circle has no visible value.
   */
  async settledCircles(stableMs = 500, timeoutMs = 10_000): Promise<DrawnCircles> {
    const settled = await this.settled(() => this.circles(), stableMs, timeoutMs, 'moving or fading', '');
    const circles = settled
      .filter(({ opacity }) => opacity === 1)
      .map(({ text, x, y, ...circle }) => {
        if (text !== null) return { ...circle, text, x, y };
        throw new Error(`the list node drawn at (${x}, ${y}) on screen has no visible value in its circle; the circles drawn: ${JSON.stringify(settled)}`);
      });
    const touching = circles.flatMap((a, i) =>
      circles
        .slice(i + 1)
        .filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < (a.width + b.width) / 2)
        .map((b) => [a.text, b.text].sort().join(' and ')),
    );
    const cutOff = circles.filter(({ width, textWidth }) => textWidth > width).map(({ text }) => text);
    return { nodes: circles.map(({ text }) => text).sort(), touching, cutOff, onHover: circles.flatMap(({ title }) => title ?? []).sort() };
  }

  /**
   * How many fully visible arrows go back over a list, once the drawing has stopped changing: a circular list's
   * last one, and a node's to itself.
   */
  async settledArrowsBack(stableMs = 500, timeoutMs = 10_000): Promise<number> {
    const read = () =>
      this.visualiser
        .locator('#debugger-lists-canvas path[marker-end]')
        .evaluateAll((arrows) =>
          arrows
            .filter((arrow) => {
              // M x,y C x,y x,y x,y: only an arrow back bends above both its ends. A node's to itself ends on its right.
              const [, startY, , bendOutY, , bendInY, , endY] = (arrow.getAttribute('d')?.match(/-?[\d.]+/g) ?? []).map(Number);
              return Math.max(bendOutY, bendInY) < Math.min(startY, endY);
            })
            .map((arrow) => Number(getComputedStyle(arrow).opacity)),
        );
    return (await this.settled(read, stableMs, timeoutMs, 'fading', '')).filter((opacity) => opacity === 1).length;
  }

  /**
   * What the browser shows with the mouse over the label `label`, or null for nothing: the title of what's
   * under the mouse there. Wait for the drawing to settle first.
   */
  async shownOnHover(label: string): Promise<string | null> {
    const { labels } = await this.readCanvas();
    const places = labels.filter(({ text, opacity }) => text === label && opacity >= 0.5);
    if (places.length !== 1) throw new Error(`${places.length} visible labels ${label} are drawn, not 1; the labels: ${JSON.stringify(labels)}`);
    await this.visualiser.page().mouse.move(places[0].x, places[0].y);
    return this.visualiser.evaluate((pane) => [...pane.querySelectorAll(':hover')].at(-1)?.querySelector(':scope > title')?.textContent ?? null);
  }

  /**
   * Reads `read` every `stableMs` until two reads in a row match, and returns
   * that read. Both start unread, so settling takes two real reads.
   */
  private async settled<T>(
    read: () => Promise<T>,
    stableMs: number,
    timeoutMs: number,
    kept: string,
    what: string,
  ): Promise<T> {
    let previous: string | undefined;
    let current: string | undefined;
    try {
      await expect
        .poll(
          async () => {
            previous = current;
            current = JSON.stringify(await read());
            return previous !== undefined && current === previous;
          },
          { intervals: [stableMs], timeout: timeoutMs },
        )
        .toBe(true);
    } catch {
      throw new Error(`the visualiser's drawing kept ${kept} for ${timeoutMs}ms; last labels${what}: ${current}`);
    }
    return JSON.parse(current ?? '[]') as T;
  }

  /**
   * Each label in the visualiser with how opaque it is, counting its
   * ancestors' opacity, rounded to 0.01. Hidden or undisplayed counts as 0.
   */
  private async labelsWithOpacity(): Promise<LabelWithOpacity[]> {
    return this.visualiser.locator('svg text').evaluateAll((labels) =>
      labels.map((label) => {
        let opacity = 1;
        for (let el: Element | null = label; el; el = el.parentElement) {
          const style = getComputedStyle(el);
          opacity *= style.display === 'none' || style.visibility === 'hidden' ? 0 : Number(style.opacity);
        }
        return { text: label.textContent ?? '', opacity: Math.round(opacity * 100) / 100 };
      }),
    );
  }

  /**
   * Each label with its opacity (as in labelsWithOpacity), the centre and
   * width of its box on screen rounded to 1px, and whether it's in the tree
   * layer; the tree layer's lines with their ends on screen; and how many
   * pixels one of the tree's units is (a node's circle is 50 across).
   */
  private async readCanvas(): Promise<CanvasRead> {
    return this.visualiser.evaluate((box, inTreeLayerSource) => {
      const inTreeLayer = new Function(`return ${inTreeLayerSource}`)() as (el: Element) => boolean;
      const opacityOf = (el: Element) => {
        let opacity = 1;
        for (let at: Element | null = el; at; at = at.parentElement) {
          const style = getComputedStyle(at);
          opacity *= style.display === 'none' || style.visibility === 'hidden' ? 0 : Number(style.opacity);
        }
        return Math.round(opacity * 100) / 100;
      };
      const labels = [...box.querySelectorAll('svg text')].map((label) => {
        const rect = label.getBoundingClientRect();
        return {
          text: label.textContent ?? '',
          opacity: opacityOf(label),
          x: Math.round(rect.x + rect.width / 2),
          y: Math.round(rect.y + rect.height / 2),
          width: Math.round(rect.width),
          tree: inTreeLayer(label),
        };
      });
      const lines = [...box.querySelectorAll('svg line')]
        .filter((line) => inTreeLayer(line) && !line.closest('defs'))
        .map((line) => {
          const svgLine = line as SVGLineElement;
          const matrix = svgLine.getScreenCTM();
          const at = (x: number, y: number) => {
            const point = new DOMPoint(x, y).matrixTransform(matrix ?? undefined);
            return [Math.round(point.x), Math.round(point.y)];
          };
          const [x1, y1] = at(svgLine.x1.baseVal.value, svgLine.y1.baseVal.value);
          const [x2, y2] = at(svgLine.x2.baseVal.value, svgLine.y2.baseVal.value);
          const id = /url\(["']?#([^"')]+)/.exec(line.getAttribute('marker-end') ?? '')?.[1];
          const marker = id ? document.getElementById(id) : null;
          return { x1, y1, x2, y2, opacity: opacityOf(line), arrowhead: marker !== null && marker.querySelector('path') !== null };
        });
      const circle = [...box.querySelectorAll('svg circle')].find((el) => !el.closest('defs') && opacityOf(el) >= 0.5);
      const pxPerUnit = circle ? Math.round((circle.getBoundingClientRect().width / 50) * 1000) / 1000 : null;
      return { labels, lines, pxPerUnit };
    }, IN_TREE_LAYER);
  }

  /**
   * Each node of a list: its opacity (as in labelsWithOpacity), its value and
   * how wide that is, its circle's centre and width, on screen, rounded to
   * 0.1px, and the full value its circle shows on hover. The list layer keeps
   * circles and texts side by side, so a circle's text is the one centred on it
   * that is at least half opaque: a freed node's stays, see-through, where
   * another node may be drawn.
   */
  private async circles(): Promise<Circle[]> {
    return this.visualiser.locator('#debugger-lists-canvas').evaluate((list) => {
      const boxOf = (el: Element) => {
        const box = el.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width };
      };
      const round = (n: number) => Math.round(n * 10) / 10;
      const opacityOf = (el: Element) => {
        let opacity = 1;
        for (let at: Element | null = el; at; at = at.parentElement) {
          const style = getComputedStyle(at);
          opacity *= style.display === 'none' || style.visibility === 'hidden' ? 0 : Number(style.opacity);
        }
        return Math.round(opacity * 100) / 100;
      };
      const texts = [...list.querySelectorAll('text')].filter((text) => opacityOf(text) >= 0.5);
      return [...list.querySelectorAll('circle')].map((circle) => {
        const { x, y, width } = boxOf(circle);
        const label = texts.find((text) => Math.hypot(boxOf(text).x - x, boxOf(text).y - y) < width / 4);
        return {
          opacity: opacityOf(circle),
          text: label?.textContent ?? null,
          title: circle.querySelector('title')?.textContent ?? null,
          textWidth: label ? round(boxOf(label).width) : 0,
          x: round(x),
          y: round(y),
          width: round(width),
        };
      });
    });
  }
}
