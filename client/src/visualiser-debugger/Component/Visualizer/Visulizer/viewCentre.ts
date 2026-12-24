import { FrontendState } from '../../../Types/frontendType';
import { Coord } from '../../../Types/geometryType';
import { TREE_SCALE } from '../Trees/TreeLayer';

const middle = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;

/** The point the locked view centres on: the average of a list's nodes, or the middle of everything beside a tree. */
export const viewCentre = ({ nodes, trees }: FrontendState): Coord => {
  if (trees === undefined || trees.nodes.length === 0) {
    return nodes.reduce(
      (acc, node) => ({ x: acc.x + node.x / nodes.length, y: acc.y + node.y / nodes.length }),
      { x: 0, y: 0 }
    );
  }
  const spots = [
    ...nodes,
    ...trees.nodes.map(({ x, y }) => ({ x: x * TREE_SCALE, y: y * TREE_SCALE })),
  ];
  return { x: middle(spots.map(({ x }) => x)), y: middle(spots.map(({ y }) => y)) };
};
