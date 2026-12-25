import type { ListEffect } from './listEffects';
import type { ListShape } from './listShape';
import type { DrawnListNode, ListArrow, ListStep, ListTone } from './listSteps';

type PlacedNode = Omit<DrawnListNode, 'next'> & { next: string | null };

/** What is drawn so far. Tones and pointers stay until the last step. */
export type ListDrawing = {
  head: string | null;
  nodes: ReadonlyMap<string, PlacedNode>;
  pointers: ReadonlyMap<string, number>;
};

/** The whole list on the row, all plain. */
export const drawList = ({ head, nodes }: ListShape): ListDrawing => ({
  head,
  nodes: new Map(
    nodes.map((node, place) => [node.key, { ...node, at: 'row', place, tone: 'plain' }])
  ),
  pointers: new Map(),
});

const withNode = (drawing: ListDrawing, node: PlacedNode): ListDrawing => ({
  ...drawing,
  nodes: new Map(drawing.nodes).set(node.key, node),
});

const changeNode = (drawing: ListDrawing, key: string, change: Partial<PlacedNode>) => {
  const node = drawing.nodes.get(key);
  return node === undefined ? drawing : withNode(drawing, { ...node, ...change });
};

const point = (
  drawing: ListDrawing,
  name: string,
  key: string,
  freed: ReadonlySet<string>
): ListDrawing => {
  const place = drawing.nodes.get(key)?.place;
  if (place === undefined) return drawing;
  const passed = [...drawing.pointers].some(([other, at]) => other !== name && at === place);
  const reached: ListTone | null = freed.has(key) ? 'lit' : null;
  const tone = passed ? 'red' : reached;
  const pointers = new Map(drawing.pointers).set(name, place);
  return changeNode({ ...drawing, pointers }, key, tone === null ? {} : { tone });
};

const endOfRow = ({ nodes }: ListDrawing) =>
  Math.max(0, ...[...nodes.values()].map(({ at, place }) => (at === 'row' ? place + 1 : 0)));

/**
 * Draws what one line did on top of what is drawn, or gives back the same
 * drawing if that changes nothing. `freed` is every node the operation frees.
 */
export const applyToList = (
  drawing: ListDrawing,
  effect: ListEffect,
  after: ListShape,
  freed: ReadonlySet<string>
): ListDrawing => {
  switch (effect.does) {
    case 'add': {
      if (drawing.nodes.has(effect.node.key)) return drawing;
      const finalPlace = after.nodes.findIndex(({ key }) => key === effect.node.key);
      if (finalPlace === -1) return drawing;
      const at = finalPlace === after.nodes.length - 1 ? 'row' : 'below';
      const place = at === 'row' ? Math.max(finalPlace, endOfRow(drawing)) : finalPlace;
      const { value } = after.nodes[finalPlace];
      return withNode(drawing, { ...effect.node, value, at, place, tone: 'lit' });
    }
    case 'point':
      return point(drawing, effect.name, effect.key, freed);
    case 'compare':
      return changeNode(drawing, effect.key, { tone: effect.tone });
    case 'moveHead':
      return { ...drawing, head: effect.to };
    case 'relink':
      return changeNode(drawing, effect.from, { next: effect.to });
    case 'free': {
      if (!drawing.nodes.has(effect.key)) return drawing;
      const nodes = new Map(drawing.nodes);
      nodes.delete(effect.key);
      return { ...drawing, nodes };
    }
    default:
      return effect satisfies never;
  }
};

const BEFORE_THE_ROW = { at: 'row', place: -1 } as const;

export const pictureOfList = (drawing: ListDrawing, line: number): ListStep => {
  const arrow = (from: Pick<PlacedNode, 'at' | 'place'>, to: string | null): ListArrow | null => {
    const target = to === null ? undefined : drawing.nodes.get(to);
    if (target === undefined) return null;
    const alongTheRow = from.at === 'row' && target.at === 'row';
    return { to: target.key, curved: alongTheRow && target.place !== from.place + 1 };
  };
  const nodes = [...drawing.nodes.values()]
    .map((node) => ({ ...node, next: arrow(node, node.next) }))
    .sort((a, b) => a.place - b.place || Number(a.at === 'row') - Number(b.at === 'row'));
  return {
    line,
    head: arrow(BEFORE_THE_ROW, drawing.head),
    nodes,
    pointers: [...drawing.pointers].map(([name, place]) => ({ name, place })),
  };
};
