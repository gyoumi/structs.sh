import { FrontendState } from '../../../Types/frontendType';
import { Coord } from '../../../Types/geometryType';
import { LIST_SCALE } from '../Lists/ListLayer';
import { TREE_SCALE } from '../Trees/TreeLayer';

const middle = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;

/** The middle of the bounding box of all drawn tree and list nodes, in canvas units. */
export const viewCentre = ({ trees, lists }: FrontendState): Coord => {
  const spots: Coord[] = [
    ...(trees?.nodes.map(({ x, y }) => ({ x: x * TREE_SCALE, y: y * TREE_SCALE })) ?? []),
    ...(lists?.nodes.map(({ x, y }) => ({ x: x * LIST_SCALE, y: y * LIST_SCALE })) ?? []),
  ];
  if (spots.length === 0) return { x: 0, y: 0 };
  return { x: middle(spots.map(({ x }) => x)), y: middle(spots.map(({ y }) => y)) };
};
