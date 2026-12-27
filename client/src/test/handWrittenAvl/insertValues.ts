import updateNodePositions, {
  treeBounds,
} from '@/visualiser-src/binary-search-tree-visualiser/util/helpers';
import HandWrittenAVLProducer from './HandWrittenAVLProducer';
import HandWrittenAVLNode from './HandWrittenAVLNode';
import { AVLRoot, rotateLeft, rotateRight } from './rotate';

/** Returns whether to keep rebalancing on the way up: false after a duplicate. */
const insertBelow = (
  tree: AVLRoot,
  parent: HandWrittenAVLNode | null,
  root: HandWrittenAVLNode,
  isInsertLeft: boolean,
  input: number,
  animationProducer: HandWrittenAVLProducer
): boolean => {
  if (root.value > input) {
    animationProducer.countNodePassed();
    const isLeafParent = root.left == null;
    if (isLeafParent) {
      root.left = HandWrittenAVLNode.from(input);
      updateNodePositions(tree.root);
      animationProducer.setTargetBounds(treeBounds(tree.root));
    }
    animationProducer.doAnimationAndHighlight(4, animationProducer.halfHighlightNode, root);
    animationProducer.doAnimationAndHighlight(
      5,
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
      animationProducer.doAnimation(animationProducer.unhighlightNode, root.left!);
    } else if (!insertBelow(tree, root, root.left!, true, input, animationProducer)) {
      return false;
    }
  } else if (root.value < input) {
    animationProducer.countNodePassed();
    const isLeafParent = root.right == null;
    if (isLeafParent) {
      root.right = HandWrittenAVLNode.from(input);
      updateNodePositions(tree.root);
      animationProducer.setTargetBounds(treeBounds(tree.root));
    }
    animationProducer.doAnimationAndHighlight(6, animationProducer.halfHighlightNode, root);
    animationProducer.doAnimationAndHighlight(
      7,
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
      animationProducer.doAnimation(animationProducer.unhighlightNode, root.right!);
    } else if (!insertBelow(tree, root, root.right!, false, input, animationProducer)) {
      return false;
    }
  } else {
    animationProducer.countNodePassed();
    animationProducer.doAnimationAndHighlight(8, animationProducer.halfHighlightNodeRed, root);
    animationProducer.doAnimationAndHighlight(9, animationProducer.unhighlightBST, tree.root);

    return false;
  }
  root.updateHeight();
  if (root.balance > 1) {
    animationProducer.doAnimationAndHighlight(13, animationProducer.highlightNode, root);
    if (root.left != null && input > root.left.value) {
      animationProducer.doAnimationAndHighlight(14, animationProducer.highlightNode, root.left);
      animationProducer.highlightCode(15);
      rotateLeft(tree, root, root.left, true, animationProducer);
    }
    animationProducer.highlightCode(16);
    rotateRight(tree, parent, root, isInsertLeft, animationProducer);
  } else if (root.balance < -1) {
    animationProducer.doAnimationAndHighlight(17, animationProducer.highlightNode, root);
    if (root.right != null && input < root.right.value) {
      animationProducer.doAnimationAndHighlight(18, animationProducer.highlightNode, root.right);
      animationProducer.highlightCode(19);
      rotateRight(tree, root, root.right, false, animationProducer);
    }
    animationProducer.highlightCode(20);
    rotateLeft(tree, parent, root, isInsertLeft, animationProducer);
  } else {
    animationProducer.doAnimationAndHighlight(21, animationProducer.highlightNode, root);
    animationProducer.doAnimationAndHighlight(
      22,
      animationProducer.unhighlightNodeAndPointers,
      root
    );
  }

  return true;
};

const insertOne = (
  tree: AVLRoot,
  input: number,
  animationProducer: HandWrittenAVLProducer
): void => {
  if (tree.root === null) {
    tree.root = HandWrittenAVLNode.from(input);
    updateNodePositions(tree.root);
    animationProducer.setTargetBounds(treeBounds(tree.root));
    animationProducer.doAnimationAndHighlight(3, animationProducer.createNode, tree.root, true);
    animationProducer.doAnimation(animationProducer.unhighlightBST, tree.root);
  } else {
    insertBelow(tree, null, tree.root, false, input, animationProducer);
  }
};

/** Inserts `values` into `tree` in order with AVL rebalancing, animating every insert on one timeline. */
export const insertValues = (tree: AVLRoot, values: number[]): HandWrittenAVLProducer => {
  const animationProducer = new HandWrittenAVLProducer();
  animationProducer.renderInsertCode();
  values.forEach((input) => insertOne(tree, input, animationProducer));
  return animationProducer;
};
