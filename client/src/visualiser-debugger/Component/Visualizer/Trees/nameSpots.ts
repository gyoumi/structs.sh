import type { DrawnTrees } from './drawTrees';

const LAST_BASELINE_ABOVE_NODE = 34;
const BASELINE_STEP = 20;
const REACH_TOWARDS_PARENT = 18;
const GAP_BETWEEN_NAMES = 6;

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

type PlacedName = NameSpot & { name: string; width: number };

const overlap = (a: PlacedName, b: PlacedName) =>
  Math.abs(a.y - b.y) < BASELINE_STEP &&
  Math.abs(a.x - b.x) < (a.width + b.width) / 2 + GAP_BETWEEN_NAMES;

/** Where each name goes: stacked above its node, clear of the edge from its parent and of names to the left. */
export const nameSpots = (
  trees: DrawnTrees,
  widthOf: (name: string) => number
): Map<string, NameSpot> => {
  const placed: PlacedName[] = [];
  trees.names.forEach(({ key, names }) => {
    const node = trees.nodes.find((each) => each.key === key)!;
    const parent = parentOf(node, trees);
    const reach = Math.max(...names.map(widthOf)) / 2 - REACH_TOWARDS_PARENT;
    const shift = parent === undefined ? 0 : Math.max(0, reach) * Math.sign(node.x - parent.x);
    let stack = names.map((name, index) => ({
      name,
      width: widthOf(name),
      x: node.x + shift,
      y: node.y - LAST_BASELINE_ABOVE_NODE - (names.length - 1 - index) * BASELINE_STEP,
    }));
    while (stack.some((name) => placed.some((other) => overlap(name, other)))) {
      stack = stack.map((name) => ({ ...name, y: name.y - BASELINE_STEP }));
    }
    placed.push(...stack);
  });
  return new Map(placed.map(({ name, x, y }) => [name, { x, y }]));
};
