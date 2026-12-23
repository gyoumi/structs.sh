import GraphicalBSTNode from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalBSTNode';
import updateNodePositions, {
  treeBounds,
} from '@/visualiser-src/binary-search-tree-visualiser/util/helpers';
import HandWrittenInsertProducer from './HandWrittenInsertProducer';

// binary-search-tree-visualiser/data-structure/bstInsert.ts before step 3
// (see HandWrittenBST.ts), unchanged but for its imports and producer.

/** The tree an insert adds to. */
export interface BSTRoot {
  root: GraphicalBSTNode | null;
}

const insertBelow = (
  tree: BSTRoot,
  root: GraphicalBSTNode,
  input: number,
  animationProducer: HandWrittenInsertProducer
): void => {
  if (root.value > input) {
    animationProducer.countNodePassed();
    const isLeafParent = root.left == null;
    if (isLeafParent) {
      root.left = GraphicalBSTNode.from(input);
      updateNodePositions(tree.root);
      animationProducer.setTargetBounds(treeBounds(tree.root));
    }
    animationProducer.doAnimationAndHighlight(5, animationProducer.halfHighlightNode, root);
    animationProducer.doAnimationAndHighlight(
      6,
      animationProducer.highlightLine,
      root.leftLineTarget,
      root.leftArrowTarget,
      true
    );
    if (isLeafParent) {
      animationProducer.doAnimationAndHighlight(
        3,
        animationProducer.createAndLayoutNode,
        root.left!,
        tree.root,
        true
      );
    } else {
      insertBelow(tree, root.left!, input, animationProducer);
    }
  } else if (root.value < input) {
    animationProducer.countNodePassed();
    const isLeafParent = root.right == null;
    if (isLeafParent) {
      root.right = GraphicalBSTNode.from(input);
      updateNodePositions(tree.root);
      animationProducer.setTargetBounds(treeBounds(tree.root));
    }
    animationProducer.doAnimationAndHighlight(7, animationProducer.halfHighlightNode, root);
    animationProducer.doAnimationAndHighlight(
      8,
      animationProducer.highlightLine,
      root.rightLineTarget,
      root.rightArrowTarget,
      true
    );
    if (isLeafParent) {
      animationProducer.doAnimationAndHighlight(
        3,
        animationProducer.createAndLayoutNode,
        root.right!,
        tree.root,
        true
      );
    } else {
      insertBelow(tree, root.right!, input, animationProducer);
    }
  } else {
    animationProducer.countNodePassed();
    animationProducer.doAnimation(animationProducer.halfHighlightNodeRed, root);
    animationProducer.doAnimationAndHighlight(9, animationProducer.unhighlightBST, tree.root);
  }
};

const insertOne = (
  tree: BSTRoot,
  input: number,
  animationProducer: HandWrittenInsertProducer
): void => {
  if (tree.root === null) {
    tree.root = GraphicalBSTNode.from(input);
    updateNodePositions(tree.root);
    animationProducer.setTargetBounds(treeBounds(tree.root));
    animationProducer.doAnimationAndHighlight(3, animationProducer.createNode, tree.root, true);
    animationProducer.doAnimation(animationProducer.unhighlightBST, tree.root);
  } else {
    insertBelow(tree, tree.root, input, animationProducer);
    animationProducer.doAnimationAndHighlight(9, animationProducer.unhighlightBST, tree.root);
  }
};

/** Inserts `values` into `tree` in order, animating every insert on one timeline. */
export const insertValues = (tree: BSTRoot, values: number[]): HandWrittenInsertProducer => {
  const animationProducer = new HandWrittenInsertProducer();
  animationProducer.renderInsertCode();
  values.forEach((input) => insertOne(tree, input, animationProducer));
  return animationProducer;
};
