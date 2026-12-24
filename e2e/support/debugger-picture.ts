import type { RawCanvas, RawLayer, RawLine, RawName, RawNode } from './canvas-reader';

/**
 * What the debugger's canvas shows, from a read of it (canvas-reader.ts), split into what's drawn and
 * where it's drawn (docs/structs-compiler.md, section 13). Only shapes at least half opaque count.
 *
 * A node is named by its label. When two nodes of a layer have the same label, each is named by its label
 * and its place in that layer's order from left to right, then top to bottom: `5#1`, `5#2`.
 */

/** One layer as drawn: tree nodes or list nodes, each list sorted. */
export type LayerDrawn = {
  nodes: string[];
  /** `from -> to` by the nodes' names; in a tree, with the side of `from` that `to` is drawn on. */
  arrows: string[];
  /** `name: node` for each pointer name and the node it's drawn on, or `(no node)`. */
  names: string[];
  /** The arrows drawn without an arrowhead, as in `arrows`. Left out when there are none. */
  noArrowhead?: string[];
};

/** The tree layer and the list, each left out when it draws nothing. */
export type Drawn = { tree?: LayerDrawn; list?: LayerDrawn };

/** Each node's centre, `[x, y]` in canvas units rounded to 1, by the node's name. */
export type Places = { tree?: Record<string, [number, number]>; list?: Record<string, [number, number]> };

/** One step as recorded. `fading` lists shapes caught part way through a fade, which a settled step has none of. */
export type Picture = { drawn: Drawn; places: Places; fading?: string[] };

const SHOWN = 0.5;
/** How far, in canvas units, an arrow's end or a list pointer's tip may be from the node it belongs to. */
const NEAR = 150;
/** How far a tree name may reach past its node's centre towards the edge coming in (section 11), in canvas units. */
const NAME_REACH = 36;

type Named = RawNode & { id: string };

/** The layer's shown nodes, each with its name. */
const nameNodes = (nodes: RawNode[]): Named[] => {
  const shown = nodes.filter(({ opacity }) => opacity >= SHOWN).sort((a, b) => a.x - b.x || a.y - b.y);
  const count = new Map<string, number>();
  shown.forEach(({ label }) => count.set(label, (count.get(label) ?? 0) + 1));
  const seen = new Map<string, number>();
  return shown.map((node) => {
    const nth = (seen.get(node.label) ?? 0) + 1;
    seen.set(node.label, nth);
    return { ...node, id: count.get(node.label)! > 1 ? `${node.label}#${nth}` : node.label };
  });
};

const nearest = (nodes: Named[], x: number, y: number): string => {
  const [closest] = [...nodes].sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  return closest && Math.hypot(closest.x - x, closest.y - y) <= NEAR ? closest.id : '(no node)';
};

const arrowOf = (nodes: Named[], line: RawLine, isTree: boolean): string => {
  const from = nearest(nodes, line.x1, line.y1);
  const to = nearest(nodes, line.x2, line.y2);
  if (!isTree) return `${from} -> ${to}`;
  const [a, b] = [nodes.find(({ id }) => id === from), nodes.find(({ id }) => id === to)];
  const side = !a || !b || Math.abs(a.x - b.x) < 1 ? 'same column' : b.x < a.x ? 'left' : 'right';
  return `${from} -> ${to} (${side})`;
};

/** A list name is on the node its arrow points up at. */
const listNameOwner = (nodes: Named[], name: RawName) => nearest(nodes.filter(({ y }) => y < name.y), name.x, name.y);

/**
 * A tree's names with one x are one stack, above their node: the nearest node below the stack whose
 * centre the stack's widest name reaches past by no more than NAME_REACH.
 */
const treeNameOwner = (nodes: Named[], names: RawName[], name: RawName) => {
  const stack = names.filter((other) => Math.abs(other.x - name.x) < 1);
  const reach = Math.max(0, Math.max(...stack.map(({ width }) => width)) / 2 - NAME_REACH) + 2;
  const lowest = Math.max(...stack.map(({ y }) => y));
  const [owner] = nodes
    .filter((node) => node.y > lowest && Math.abs(node.x - name.x) <= reach)
    .sort((a, b) => Math.abs(a.x - name.x) - Math.abs(b.x - name.x) || a.y - b.y);
  return owner?.id ?? '(no node)';
};

const layerOf = (raw: RawLayer, isTree: boolean): { drawn?: LayerDrawn; places?: Record<string, [number, number]> } => {
  const nodes = nameNodes(raw.nodes);
  const lines = raw.lines.filter(({ opacity, x1, y1, x2, y2 }) => opacity >= SHOWN && Math.hypot(x2 - x1, y2 - y1) >= 1);
  const names = raw.names.filter(({ opacity, name }) => opacity >= SHOWN && name.trim() !== '');
  if (nodes.length + lines.length + names.length === 0) return {};
  const arrows = lines.map((line) => ({ arrow: arrowOf(nodes, line, isTree), arrowhead: line.arrowhead }));
  const noArrowhead = arrows.filter(({ arrowhead }) => !arrowhead).map(({ arrow }) => arrow);
  const drawn: LayerDrawn = {
    nodes: nodes.map(({ id }) => id).sort(),
    arrows: arrows.map(({ arrow }) => arrow).sort(),
    names: names
      .map((name) => `${name.name}: ${isTree ? treeNameOwner(nodes, names, name) : listNameOwner(nodes, name)}`)
      .sort(),
    ...(noArrowhead.length ? { noArrowhead: noArrowhead.sort() } : {}),
  };
  const places = Object.fromEntries(
    [...nodes].sort((a, b) => a.id.localeCompare(b.id)).map(({ id, x, y }) => [id, [Math.round(x), Math.round(y)] as [number, number]]),
  );
  return { drawn, places };
};

/** Shapes part way through a fade, as `tree node 5 at 0.4`. */
const fadingIn = (raw: RawCanvas): string[] =>
  (['tree', 'list'] as const).flatMap((layer) => [
    ...raw[layer].nodes.filter(isFading).map(({ label, opacity }) => `${layer} node ${label} at ${opacity}`),
    ...raw[layer].lines.filter(isFading).map(({ x1, y1, x2, y2, opacity }) => `${layer} arrow (${x1}, ${y1}) to (${x2}, ${y2}) at ${opacity}`),
    ...raw[layer].names.filter(isFading).map(({ name, opacity }) => `${layer} name ${name} at ${opacity}`),
  ]);

const isFading = ({ opacity }: { opacity: number }) => opacity > 0.02 && opacity < 0.98;

/** What a read of the canvas shows. */
export const pictureOf = (raw: RawCanvas): Picture => {
  const tree = layerOf(raw.tree, true);
  const list = layerOf(raw.list, false);
  const fading = fadingIn(raw);
  return {
    drawn: { ...(tree.drawn ? { tree: tree.drawn } : {}), ...(list.drawn ? { list: list.drawn } : {}) },
    places: { ...(tree.places ? { tree: tree.places } : {}), ...(list.places ? { list: list.places } : {}) },
    ...(fading.length ? { fading } : {}),
  };
};

/** A picture in words, for failure messages: `tree 5, 3 (5 -> 3 (left)) names root: 5; list empty`. */
export const describeDrawn = ({ tree, list }: Drawn): string =>
  [
    ['tree', tree],
    ['list', list],
  ]
    .map(([layer, drawn]) =>
      typeof drawn === 'object'
        ? `${layer} nodes [${drawn.nodes.join(', ')}], arrows [${drawn.arrows.join(', ')}], names [${drawn.names.join(', ')}]` +
          (drawn.noArrowhead ? `, arrows with no arrowhead [${drawn.noArrowhead.join(', ')}]` : '')
        : `no ${layer}`,
    )
    .join('; ');
