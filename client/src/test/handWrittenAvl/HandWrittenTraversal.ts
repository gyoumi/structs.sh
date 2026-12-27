import GraphicalBSTNode from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalBSTNode';
import HandWrittenTraverseProducer from './HandWrittenTraverseProducer';

export default class HandWrittenTraversal {
  public static inorderTraversal(root: GraphicalBSTNode | null): HandWrittenTraverseProducer {
    const animationProducer: HandWrittenTraverseProducer = new HandWrittenTraverseProducer();

    animationProducer.renderInorderTraversalCode();
    HandWrittenTraversal.doInorderTraversal(root, animationProducer);
    animationProducer.doAnimation(animationProducer.unhighlightBST, root);

    return animationProducer;
  }

  private static doInorderTraversal(
    node: GraphicalBSTNode | null,
    animationProducer: HandWrittenTraverseProducer
  ) {
    if (node === null) {
      return;
    }

    animationProducer.doAnimationAndHighlight(2, animationProducer.halfHighlightNode, node);
    animationProducer.doAnimationAndHighlight(
      5,
      animationProducer.highlightLine,
      node.leftLineTarget,
      node.leftArrowTarget
    );
    HandWrittenTraversal.doInorderTraversal(node.left, animationProducer);
    animationProducer.doAnimationAndHighlight(6, animationProducer.highlightNode, node);
    animationProducer.doAnimationAndHighlight(
      7,
      animationProducer.highlightLine,
      node.rightLineTarget,
      node.rightArrowTarget
    );
    HandWrittenTraversal.doInorderTraversal(node.right, animationProducer);
  }

  public static preorderTraversal(root: GraphicalBSTNode | null): HandWrittenTraverseProducer {
    const animationProducer: HandWrittenTraverseProducer = new HandWrittenTraverseProducer();

    animationProducer.renderPreorderTraversalCode();
    HandWrittenTraversal.doPreorderTraversal(root, animationProducer);
    animationProducer.doAnimation(animationProducer.unhighlightBST, root);

    return animationProducer;
  }

  private static doPreorderTraversal(
    node: GraphicalBSTNode | null,
    animationProducer: HandWrittenTraverseProducer
  ) {
    if (node === null) {
      return;
    }

    animationProducer.doAnimationAndHighlight(2, animationProducer.halfHighlightNode, node);
    animationProducer.doAnimationAndHighlight(5, animationProducer.highlightNode, node);
    animationProducer.doAnimationAndHighlight(
      6,
      animationProducer.highlightLine,
      node.leftLineTarget,
      node.leftArrowTarget
    );
    HandWrittenTraversal.doPreorderTraversal(node.left, animationProducer);
    animationProducer.doAnimationAndHighlight(
      7,
      animationProducer.highlightLine,
      node.rightLineTarget,
      node.rightArrowTarget
    );
    HandWrittenTraversal.doPreorderTraversal(node.right, animationProducer);
  }

  public static postorderTraversal(root: GraphicalBSTNode | null): HandWrittenTraverseProducer {
    const animationProducer: HandWrittenTraverseProducer = new HandWrittenTraverseProducer();

    animationProducer.renderPostorderTraversalCode();
    HandWrittenTraversal.doPostorderTraversal(root, animationProducer);
    animationProducer.doAnimation(animationProducer.unhighlightBST, root);

    return animationProducer;
  }

  private static doPostorderTraversal(
    node: GraphicalBSTNode | null,
    animationProducer: HandWrittenTraverseProducer
  ) {
    if (node === null) {
      return;
    }

    animationProducer.doAnimationAndHighlight(2, animationProducer.halfHighlightNode, node);
    animationProducer.doAnimationAndHighlight(
      5,
      animationProducer.highlightLine,
      node.leftLineTarget,
      node.leftArrowTarget
    );
    HandWrittenTraversal.doPostorderTraversal(node.left, animationProducer);
    animationProducer.doAnimationAndHighlight(
      6,
      animationProducer.highlightLine,
      node.rightLineTarget,
      node.rightArrowTarget
    );
    HandWrittenTraversal.doPostorderTraversal(node.right, animationProducer);
    animationProducer.doAnimationAndHighlight(7, animationProducer.highlightNode, node);
  }
}
