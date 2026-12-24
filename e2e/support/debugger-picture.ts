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
  /** List names whose pointer is drawn wrong, as `curr: its arrow has no arrowhead`. Left out when there are none. */
  nameFaults?: string[];
};

/** The tree layer and the list, each left out when it draws nothing. */
export type Drawn = { tree?: LayerDrawn; list?: LayerDrawn };

/** Each node's centre, `[x, y]` in canvas units rounded to 1, by the node's name. */
export type Places = { tree?: Record<string, [number, number]>; list?: Record<string, [number, number]> };

/** One step as recorded. `fading` lists shapes caught part way through a fade, which a settled step has none of. */
export type Picture = { drawn: Drawn; places: Places; fading?: string[] };

const SHOWN = 0.5;
/**
 * How far, in canvas units, an arrow's end or a list pointer's tip may be from the node it belongs to. Every
 * recording's arrows end 52 to 80 from their nodes' centres, and list pointers' tips 70.
 */
const NEAR = 105;
/** How far a tree name may reach past its node's centre towards the edge coming in (section 11), in canvas units. */
const NAME_REACH = 36;
/**
 * A tree's names stack BASELINE_STEP apart, the lowest LAST_BASELINE above its node's centre, or a few steps higher
 * when it's lifted clear of other names (nameSpots.ts, in canvas units). A stack further up is on no node.
 */
const BASELINE_STEP = 40;
const LAST_BASELINE = 68;
const MOST_LIFTS = 3;
/** How far a list name's text may be from where it's drawn: TEXT_BELOW + BASELINE_STEP a name under its arrow's start. */
const TEXT_BELOW = 20;
const TEXT_SLACK = 10;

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

/** What's wrong with how a list name's pointer is drawn, as `curr: its arrow has no arrowhead`. */
const pointerFaults = ({ name, pointer }: RawName): string[] => {
  if (!pointer) return [];
  const textBy =
    Math.abs(pointer.textX - pointer.x1) <= TEXT_SLACK &&
    Math.abs(pointer.textY - pointer.y1 - TEXT_BELOW - BASELINE_STEP * pointer.index) <= TEXT_SLACK;
  return [
    ...(pointer.opacity < SHOWN ? [`${name}: its arrow isn't drawn`] : []),
    ...(pointer.arrowhead ? [] : [`${name}: its arrow has no arrowhead`]),
    ...(textBy ? [] : [`${name}: its text is at (${Math.round(pointer.textX)}, ${Math.round(pointer.textY)}), not under its arrow`]),
  ];
};

/** The names with `name`'s x whose baselines run BASELINE_STEP apart from it: one stack, above one node. */
const stackOf = (names: RawName[], name: RawName): RawName[] => {
  const column = names.filter((other) => Math.abs(other.x - name.x) < 1).sort((a, b) => a.y - b.y);
  const at = column.indexOf(name);
  let [top, bottom] = [at, at];
  while (top > 0 && Math.abs(column[top].y - column[top - 1].y - BASELINE_STEP) <= 2) top--;
  while (bottom < column.length - 1 && Math.abs(column[bottom + 1].y - column[bottom].y - BASELINE_STEP) <= 2) bottom++;
  return column.slice(top, bottom + 1);
};

/**
 * A tree name's node: the one its stack sits above, LAST_BASELINE (plus up to MOST_LIFTS of BASELINE_STEP) over its
 * centre, which the stack's widest name reaches past by no more than NAME_REACH.
 */
const treeNameOwner = (nodes: Named[], names: RawName[], name: RawName) => {
  const stack = stackOf(names, name);
  const reach = Math.max(0, Math.max(...stack.map(({ width }) => width)) / 2 - NAME_REACH) + 2;
  const lowest = Math.max(...stack.map(({ y }) => y));
  const lifts = (node: Named) => (node.y - lowest - LAST_BASELINE) / BASELINE_STEP;
  const [owner] = nodes
    .filter((node) => Math.abs(node.x - name.x) <= reach)
    .filter((node) => lifts(node) > -0.05 && lifts(node) < MOST_LIFTS + 0.05 && Math.abs(lifts(node) - Math.round(lifts(node))) < 0.05)
    .sort((a, b) => a.y - b.y || Math.abs(a.x - name.x) - Math.abs(b.x - name.x));
  return owner?.id ?? '(no node)';
};

const layerOf = (raw: RawLayer, isTree: boolean): { drawn?: LayerDrawn; places?: Record<string, [number, number]> } => {
  const nodes = nameNodes(raw.nodes);
  const lines = raw.lines.filter(({ opacity, x1, y1, x2, y2 }) => opacity >= SHOWN && Math.hypot(x2 - x1, y2 - y1) >= 1);
  const names = raw.names.filter(({ opacity, name }) => opacity >= SHOWN && name.trim() !== '');
  if (nodes.length + lines.length + names.length === 0) return {};
  const arrows = lines.map((line) => ({ arrow: arrowOf(nodes, line, isTree), arrowhead: line.arrowhead }));
  const noArrowhead = arrows.filter(({ arrowhead }) => !arrowhead).map(({ arrow }) => arrow);
  const nameFaults = names.flatMap(pointerFaults);
  const drawn: LayerDrawn = {
    nodes: nodes.map(({ id }) => id).sort(),
    arrows: arrows.map(({ arrow }) => arrow).sort(),
    names: names
      .map((name) => `${name.name}: ${isTree ? treeNameOwner(nodes, names, name) : listNameOwner(nodes, name)}`)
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
