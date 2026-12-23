import { actualNodeDiameter } from '../../common/constants';
import type { DrawingBounds } from '../../common/AnimationProducer';
import { lineDiffY, canvasPadding } from '../../common/settings';
import GraphicalBSTNode from '../data-structure/GraphicalBSTNode';

const NODE_STEP_X = 64;
const NODE_RADIUS = actualNodeDiameter / 2;

export type Spot = { x: number; y: number };

/** Where a node at this inorder column and tree depth is drawn. */
export const nodeSpot = (column: number, depth: number): Spot => ({
  x: canvasPadding + column * NODE_STEP_X,
  y: canvasPadding + depth * lineDiffY,
});

/** Axis-aligned bounds enclosing a node circle at each of `spots`. */
export const boundsAround = (spots: Spot[]): DrawingBounds | null => {
  if (spots.length === 0) return null;
  const xs = spots.map(({ x }) => x);
  const ys = spots.map(({ y }) => y);
  const minX = Math.min(...xs) - NODE_RADIUS;
  const minY = Math.min(...ys) - NODE_RADIUS;
  const maxX = Math.max(...xs) + NODE_RADIUS;
  const maxY = Math.max(...ys) + NODE_RADIUS;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
};

/** Axis-aligned bounds enclosing every node circle in `root` at its current `(x, y)` coordinates. */
export const treeBounds = (root: GraphicalBSTNode | null): DrawingBounds | null => {
  const spots: Spot[] = [];
  const walk = (node: GraphicalBSTNode | null) => {
    if (node === null) return;
    spots.push({ x: node.x, y: node.y });
    walk(node.left);
    walk(node.right);
  };
  walk(root);
  return boundsAround(spots);
};

/** Places every node at its inorder column (`x`) and tree depth (`y`) so nodes never overlap at any depth. */
const updateNodePositions = (root: GraphicalBSTNode | null): void => {
  let column = 0;
  const place = (node: GraphicalBSTNode | null, depth: number) => {
    if (node === null) return;
    place(node.left, depth + 1);
    const { x, y } = nodeSpot(column, depth);
    node.x = x;
    node.y = y;
    column += 1;
    place(node.right, depth + 1);
  };
  place(root, 0);
};

export default updateNodePositions;
