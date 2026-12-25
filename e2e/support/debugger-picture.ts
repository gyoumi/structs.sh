import type { RawCanvas, RawLayer, RawLine, RawMarker, RawName, RawNode } from './canvas-reader';

/**
 * What the debugger's canvas shows, from a read of it (canvas-reader.ts), split into what's drawn and
 * where it's drawn (docs/structs-compiler.md, sections 13 & 18). Only shapes at least half opaque count.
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
  /** List names whose pointer marker is missing, as `curr: its pointer marker isn't drawn`. Left out when there are none. */
  nameFaults?: string[];
};

/** The tree layer and the list, each left out when it draws nothing. */
export type Drawn = { tree?: LayerDrawn; list?: LayerDrawn };

/** Each node's centre, `[x, y]` in canvas units rounded to 1, by the node's name. */
export type Places = { tree?: Record<string, [number, number]>; list?: Record<string, [number, number]> };

/** One step as recorded. `fading` lists shapes caught part way through a fade, which a settled step has none of. */
export type Picture = { drawn: Drawn; places: Places; fading?: string[] };

const SHOWN = 0.5;
/** How far, in canvas units, an arrow's end may be from the node it belongs to. */
const NEAR = 105;
/**
 * Where the page puts a tree node's names (nameSpots.ts, in canvas units): stacked BASELINE_STEP apart, the lowest
 * LAST_BASELINE above the node's centre, or whole BASELINE_STEPs higher when lifted clear of other names; and moved
 * away from the edge coming in from its parent by half the widest name, less NAME_REACH.
 */
const NAME_REACH = 36;
const BASELINE_STEP = 40;
const LAST_BASELINE = 68;
/** Where the page puts a list node's pointer marker tip and first name baseline (listNameSpots.ts, in canvas units). */
const LIST_MARKER_Y = 54;
const LIST_FIRST_BASELINE = 148;
const LIST_X_REACH_MARGIN = 16;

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

/** The names with `name`'s x whose baselines run BASELINE_STEP apart from it: one stack, on one node. */
const stackOf = (names: RawName[], name: RawName, xTolerance = 2): RawName[] => {
  const column = names.filter((other) => Math.abs(other.x - name.x) <= xTolerance).sort((a, b) => a.y - b.y);
  const at = column.indexOf(name);
  let [top, bottom] = [at, at];
  while (top > 0 && Math.abs(column[top].y - column[top - 1].y - BASELINE_STEP) <= 2) top--;
  while (bottom < column.length - 1 && Math.abs(column[bottom + 1].y - column[bottom].y - BASELINE_STEP) <= 2) bottom++;
  return column.slice(top, bottom + 1);
};

const hasVisibleMarker = (node: Named, markers: RawMarker[]): boolean =>
  markers.some(
    (marker) =>
      marker.opacity >= SHOWN &&
      Math.abs(marker.x - node.x) <= 2 &&
      Math.abs(marker.y - (node.y + LIST_MARKER_Y)) <= 4,
  );

/** Matches a list name's stack to the owning list node (section 18). */
const listNameOwner = (
  nodes: Named[],
  markers: RawMarker[],
  names: RawName[],
  name: RawName,
): Named | undefined => {
  const stack = stackOf(names, name, 2);
  const topBaseline = Math.min(...stack.map(({ y }) => y));
  const widest = Math.max(...stack.map(({ width }) => width));
  const candidates = nodes.filter((node) => {
    if (topBaseline < node.y + LIST_FIRST_BASELINE - 2) return false;
    const drops = (topBaseline - (node.y + LIST_FIRST_BASELINE)) / BASELINE_STEP;
    if (drops <= -0.05 || Math.abs(drops - Math.round(drops)) >= 0.05) return false;
    return Math.abs(name.x - node.x) <= widest / 2 + LIST_X_REACH_MARGIN;
  });
  if (candidates.length <= 1) return candidates[0];
  const centered = candidates.filter((node) => Math.abs(name.x - node.x) <= 2);
  const pool1 = centered.length > 0 ? centered : candidates;
  if (pool1.length === 1) return pool1[0];
  const marked = pool1.filter((node) => hasVisibleMarker(node, markers));
  const pool2 = marked.length > 0 ? marked : pool1;
  return [...pool2].sort(
    (a, b) =>
      Math.abs(name.x - a.x) - Math.abs(name.x - b.x) ||
      Math.abs(topBaseline - (a.y + LIST_FIRST_BASELINE)) - Math.abs(topBaseline - (b.y + LIST_FIRST_BASELINE)),
  )[0];
};

/** Flags any list name whose owning node lacks a visible pointer marker under its circle. */
const pointerFaults = (
  names: RawName[],
  owners: ReadonlyMap<RawName, Named | undefined>,
  markers: RawMarker[],
): string[] =>
  names.flatMap((name) => {
    const owner = owners.get(name);
    if (owner === undefined || hasVisibleMarker(owner, markers)) return [];
    return [`${name.name}: its pointer marker isn't drawn`];
  });

/** The node in the row just above `node` with an arrow to it, nearest across: its parent, as nameSpots.ts finds it. */
const parentOf = (node: Named, nodes: Named[], edges: [string, string][]) => {
  const rowAbove = Math.max(...nodes.filter(({ y }) => y < node.y - 1).map(({ y }) => y));
  return edges
    .filter(([, to]) => to === node.id)
    .map(([from]) => nodes.find(({ id }) => id === from))
    .filter((from): from is Named => from !== undefined && Math.abs(from.y - rowAbove) < 1)
    .sort((a, b) => Math.abs(a.x - node.x) - Math.abs(b.x - node.x))[0];
};

/**
 * A tree name's node: the one nameSpots.ts would put its stack over, at that x and a whole number of lifts above.
 * `(30 or 70)` when more than one node could own it, `(no node)` when none could.
 */
const treeNameOwner = (nodes: Named[], edges: [string, string][], names: RawName[], name: RawName) => {
  const stack = stackOf(names, name, 1);
  const shift = Math.max(0, Math.max(...stack.map(({ width }) => width)) / 2 - NAME_REACH);
  const lowest = Math.max(...stack.map(({ y }) => y));
  const owners = nodes.filter((node) => {
    const parent = parentOf(node, nodes, edges);
    const x = node.x + (parent ? shift * Math.sign(Math.round(node.x - parent.x)) : 0);
    const lifts = (node.y - lowest - LAST_BASELINE) / BASELINE_STEP;
    return Math.abs(name.x - x) <= 2 && lifts > -0.05 && Math.abs(lifts - Math.round(lifts)) < 0.05;
  });
  if (owners.length > 1) return `(${owners.map(({ id }) => id).join(' or ')})`;
  return owners[0]?.id ?? '(no node)';
};

const layerOf = (raw: RawLayer, isTree: boolean): { drawn?: LayerDrawn; places?: Record<string, [number, number]> } => {
  const nodes = nameNodes(raw.nodes);
  const lines = raw.lines.filter(({ opacity, x1, y1, x2, y2 }) => opacity >= SHOWN && Math.hypot(x2 - x1, y2 - y1) >= 1);
  const names = raw.names.filter(({ opacity, name }) => opacity >= SHOWN && name.trim() !== '');
  if (nodes.length + lines.length + names.length === 0) return {};
  const arrows = lines.map((line) => ({ arrow: arrowOf(nodes, line, isTree), arrowhead: line.arrowhead }));
  const edges = lines.map((line): [string, string] => [nearest(nodes, line.x1, line.y1), nearest(nodes, line.x2, line.y2)]);
  const noArrowhead = arrows.filter(({ arrowhead }) => !arrowhead).map(({ arrow }) => arrow);
  const listOwners = isTree
    ? new Map<RawName, Named | undefined>()
    : new Map(names.map((name) => [name, listNameOwner(nodes, raw.markers, names, name)]));
  const nameFaults = isTree ? [] : pointerFaults(names, listOwners, raw.markers);
  const drawn: LayerDrawn = {
    nodes: nodes.map(({ id }) => id).sort(),
    arrows: arrows.map(({ arrow }) => arrow).sort(),
    names: names
      .map((name) => {
        const owner = isTree ? treeNameOwner(nodes, edges, names, name) : (listOwners.get(name)?.id ?? '(no node)');
        return `${name.name}: ${owner}`;
      })
      .sort(),
    ...(noArrowhead.length ? { noArrowhead: noArrowhead.sort() } : {}),
    ...(nameFaults.length ? { nameFaults: nameFaults.sort() } : {}),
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
    ...raw[layer].markers.filter(isFading).map(({ x, y, opacity }) => `${layer} marker (${x}, ${y}) at ${opacity}`),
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
