import type { DrawnTrees } from './drawTrees';

const LAST_BASELINE_ABOVE_NODE = 34;
const BASELINE_STEP = 20;
const REACH_TOWARDS_PARENT = 18;

export type NameSpot = { x: number; y: number };

type Node = DrawnTrees['nodes'][number];

const parentOf = (node: Node, { nodes, edges }: DrawnTrees): Node | undefined => {
  const rowAbove = Math.max(...nodes.filter(({ y }) => y < node.y).map(({ y }) => y));
  return edges
    .filter(({ to }) => to === node.key)
    .map(({ from }) => nodes.find(({ key }) => key === from)!)
    .filter(({ y }) => y === rowAbove)
    .sort((a, b) => Math.abs(a.x - node.x) - Math.abs(b.x - node.x))[0];
};

/** Where each name goes: stacked above its node, clear of the edge from the node's parent. */
export const nameSpots = (
  trees: DrawnTrees,
  widthOf: (name: string) => number
): Map<string, NameSpot> => {
  const spots = new Map<string, NameSpot>();
  trees.names.forEach(({ key, names }) => {
    const node = trees.nodes.find((each) => each.key === key)!;
    const parent = parentOf(node, trees);
    const overlap = Math.max(...names.map(widthOf)) / 2 - REACH_TOWARDS_PARENT;
    const shift = parent === undefined ? 0 : Math.max(0, overlap) * Math.sign(node.x - parent.x);
    names.forEach((name, index) => {
      const below = names.length - 1 - index;
      spots.set(name, {
        x: node.x + shift,
        y: node.y - LAST_BASELINE_ABOVE_NODE - below * BASELINE_STEP,
      });
    });
  });
  return spots;
};
