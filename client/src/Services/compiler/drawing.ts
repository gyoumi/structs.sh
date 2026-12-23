import type { Effect, Link } from './stopEffects';
import { childOf, layOut, type Place, type Side, SIDES, type TreeShape } from './treeShape';
import type { DrawnEdge, DrawnNode, EdgeEnd, NodeTone, TreeStep } from './treeSteps';

type EdgeId = `${string} ${Side}`;

/** What is drawn so far. Tones and lit edges stay until the last step. */
export type Drawing = {
  nodes: Map<string, DrawnNode>;
  edges: Map<EdgeId, { from: string; side: Side; end: EdgeEnd }>;
  /** A lit edge belongs to its parent and side, whatever it points at. */
  lit: Set<EdgeId>;
};

const edgeId = (from: string, side: Side): EdgeId => `${from} ${side}`;

/** The whole tree at its own places, with the tones and lit edges given. */
export const drawTree = (
  shape: TreeShape,
  tones: (key: string) => NodeTone = () => 'plain',
  lit: Set<EdgeId> = new Set()
): Drawing => {
  const places = layOut(shape);
  const nodes = new Map<string, DrawnNode>();
  const edges: Drawing['edges'] = new Map();
  places.forEach(({ column, depth }, key) => {
    nodes.set(key, { key, value: shape.nodes.get(key)!.value, column, depth, tone: tones(key) });
    SIDES.forEach((side) => {
      const child = childOf(shape, key, side);
      if (child !== null) {
        edges.set(edgeId(key, side), { from: key, side, end: { at: 'node', key: child } });
      }
    });
  });
  return { nodes, edges, lit };
};

const setTone = (drawing: Drawing, key: string, tone: NodeTone) => {
  const node = drawing.nodes.get(key);
  if (node !== undefined) drawing.nodes.set(key, { ...node, tone });
};

const free = (drawing: Drawing, after: TreeShape, key: string) => {
  const freed = drawing.nodes.get(key);
  if (freed === undefined) return;
  drawing.nodes.delete(key);
  SIDES.forEach((side) => {
    drawing.edges.delete(edgeId(key, side));
    drawing.lit.delete(edgeId(key, side));
  });
  const gap: Place = { column: freed.column, depth: freed.depth };
  [...drawing.edges].forEach(([id, { from, side, end }]) => {
    if (end.at !== 'node' || end.key !== key) return;
    if (childOf(after, from, side) === null) drawing.edges.delete(id);
    else drawing.edges.set(id, { from, side, end: { at: 'gap', ...gap } });
  });
};

const relink = (drawing: Drawing, { from, side, to }: Link) => {
  if (!drawing.nodes.has(from)) return;
  const id = edgeId(from, side);
  if (to !== null && drawing.nodes.has(to)) {
    drawing.edges.set(id, { from, side, end: { at: 'node', key: to } });
  } else {
    drawing.edges.delete(id);
  }
};

/** Draws what one line did on top of what is drawn. */
export const apply = (drawing: Drawing, effect: Effect, after: TreeShape): Drawing => {
  switch (effect.does) {
    case 'enter':
      setTone(drawing, effect.key, effect.tone);
      return drawing;
    case 'print':
    case 'pickToMove':
      setTone(drawing, effect.key, 'lit');
      return drawing;
    case 'walk': {
      const id = edgeId(effect.from, effect.side);
      drawing.lit.add(id);
      if (effect.end === 'missing') {
        drawing.edges.set(id, { from: effect.from, side: effect.side, end: { at: 'missing' } });
      }
      return drawing;
    }
    case 'walkToNothing':
      return drawing;
    case 'create': {
      const created = new Set(effect.keys);
      return drawTree(
        after,
        (key) => (created.has(key) ? 'lit' : (drawing.nodes.get(key)?.tone ?? 'plain')),
        drawing.lit
      );
    }
    case 'free':
      effect.keys.forEach((key) => free(drawing, after, key));
      return drawing;
    case 'relink':
      effect.links.forEach((link) => relink(drawing, link));
      return drawing;
    default:
      return effect satisfies never;
  }
};

export const picture = (drawing: Drawing, line: number): TreeStep => {
  const nodes = [...drawing.nodes.values()].sort((a, b) => a.column - b.column);
  const columnOf = (key: string) => drawing.nodes.get(key)?.column ?? Infinity;
  const edges: DrawnEdge[] = [...drawing.edges.entries()]
    .filter(([, { from }]) => drawing.nodes.has(from))
    .map(([id, { from, side, end }]) => ({ from, side, end, lit: drawing.lit.has(id) }))
    .sort(
      (a, b) => columnOf(a.from) - columnOf(b.from) || SIDES.indexOf(a.side) - SIDES.indexOf(b.side)
    );
  return { line, nodes, edges };
};
