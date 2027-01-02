import GenericGraphicalTreeNode from '@/visualiser-src/common/GenericGraphicalTreeNode';

export default class GraphicalBSTNode extends GenericGraphicalTreeNode {}

/** A tree as drawn, from its root. */
export interface BSTRoot {
  root: GraphicalBSTNode | null;
}
