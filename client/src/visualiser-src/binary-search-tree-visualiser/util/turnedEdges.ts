import type { DrawnEdge, TreeStep } from '../../../Services/compiler/treeSteps';

type Drawing = Pick<TreeStep, 'nodes' | 'edges'>;

type EdgeRef = Pick<DrawnEdge, 'from' | 'side'>;

/** An edge that now goes the other way, as one does in a rotation: its parent became its child's child. */
type TurnedEdge = { was: EdgeRef; now: EdgeRef };

const isAt = (edge: EdgeRef, { from, side }: EdgeRef) => edge.from === from && edge.side === side;

const joins = (edge: DrawnEdge, from: string, to: string) =>
  edge.from === from && edge.end.at === 'node' && edge.end.key === to;

const anyMoved = (before: Drawing, after: Drawing) =>
  after.nodes.some(({ key, column, depth }) => {
    const old = before.nodes.find((node) => node.key === key);
    return old !== undefined && (old.column !== column || old.depth !== depth);
  });

/** The edges a single step turned round. None if no node moved: then its links just change in turn. */
export const turnedEdges = (before: Drawing, after: Drawing): TurnedEdge[] => {
  if (!anyMoved(before, after)) return [];
  return before.edges.flatMap((edge): TurnedEdge[] => {
    const { end } = edge;
    if (end.at !== 'node') return [];
    const now = after.edges.find((other) => joins(other, end.key, edge.from));
    return now === undefined ? [] : [{ was: edge, now }];
  });
};

/**
 * The drawings between `before` and `after` while the nodes stay where they
 * are: for each edge turned round, the old parent's link changes first, then
 * its new parent's.
 */
export const turningStages = (before: Drawing, after: Drawing, turned: TurnedEdge[]): Drawing[] => {
  const links = turned.flatMap(({ was, now }) => [was, now]);
  return links.map((_, index) => {
    const changed = links.slice(0, index + 1);
    const isChanged = (edge: DrawnEdge) => changed.some((link) => isAt(edge, link));
    const wasLit = (edge: DrawnEdge) => before.edges.some((old) => isAt(old, edge) && old.lit);
    return {
      nodes: before.nodes,
      edges: [
        ...before.edges.filter((edge) => !isChanged(edge)),
        ...after.edges.filter(isChanged).map((edge) => ({ ...edge, lit: wasLit(edge) })),
      ],
    };
  });
};
