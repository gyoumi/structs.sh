import { getPointerStartEndCoordinates } from '@/visualiser-src/common/helpers';
import BSTInsertAnimationProducer from '@/visualiser-src/binary-search-tree-visualiser/animation-producer/BSTInsertAnimationProducer';
import { insertCodeSnippet, deleteCodeSnippet } from './codeSnippets';
import HandWrittenAVLNode from './HandWrittenAVLNode';

export default class HandWrittenAVLProducer extends BSTInsertAnimationProducer {
  private rotationCount = 0;

  /** Counts one single rotation; a double rotation counts twice. */
  public countRotation(): void {
    this.rotationCount += 1;
  }

  /** Single rotations made so far. */
  public get rotations(): number {
    return this.rotationCount;
  }

  protected get stepCounters(): Record<string, number> {
    return { rotations: this.rotationCount, nodesPassed: this.nodesPassed };
  }

  public renderInsertCode(): void {
    this.renderCode(insertCodeSnippet);
  }

  public renderDeleteCode(): void {
    this.renderCode(deleteCodeSnippet);
  }

  public unhighlightNodeAndPointers(node: HandWrittenAVLNode): void {
    this.unhighlightLine(node.leftLineTarget, node.leftArrowTarget);
    this.unhighlightLine(node.rightLineTarget, node.rightArrowTarget);
    this.unhighlightNode(node);
  }

  public highlightNodeAndLeftPointer(node: HandWrittenAVLNode): void {
    this.halfHighlightNode(node);
    this.highlightLine(node.leftLineTarget, node.leftArrowTarget, true);
  }

  public movePointerToNewRootRightChild(
    oldRoot: HandWrittenAVLNode,
    newRoot: HandWrittenAVLNode
  ): void {
    this.addSequenceAnimation(
      oldRoot.leftLineTarget
        .animate(400)
        .plot(
          getPointerStartEndCoordinates(oldRoot.x, oldRoot.y, newRoot.right!.x, newRoot.right!.y)
        )
    );
  }

  public movePointerToNewRootLeftChild(
    oldRoot: HandWrittenAVLNode,
    newRoot: HandWrittenAVLNode
  ): void {
    this.addSequenceAnimation(
      oldRoot.rightLineTarget
        .animate(400)
        .plot(getPointerStartEndCoordinates(oldRoot.x, oldRoot.y, newRoot.left!.x, newRoot.left!.y))
    );
  }

  public moveRightPointerToOldRoot(oldRoot: HandWrittenAVLNode, newRoot: HandWrittenAVLNode): void {
    this.addSequenceAnimation(
      newRoot.rightLineTarget
        .animate(400)
        .plot(getPointerStartEndCoordinates(newRoot.x, newRoot.y, oldRoot.x, oldRoot.y))
    );
  }

  public moveLeftPointerToOldRoot(oldRoot: HandWrittenAVLNode, newRoot: HandWrittenAVLNode): void {
    this.addSequenceAnimation(
      newRoot.leftLineTarget
        .animate(400)
        .plot(getPointerStartEndCoordinates(newRoot.x, newRoot.y, oldRoot.x, oldRoot.y))
    );
  }

  public assignNewRootRightPointerToOldRoot(
    oldRoot: HandWrittenAVLNode,
    newRoot: HandWrittenAVLNode
  ): void {
    this.addSequenceAnimation(
      newRoot.rightLineTarget
        .animate(1)
        .plot(getPointerStartEndCoordinates(newRoot.x, newRoot.y, oldRoot.x, oldRoot.y))
    );
    this.finishSequence(false);
    this.showLine(newRoot.rightLineTarget);
  }

  public assignNewRootLeftPointerToOldRoot(
    oldRoot: HandWrittenAVLNode,
    newRoot: HandWrittenAVLNode
  ): void {
    this.addSequenceAnimation(
      newRoot.leftLineTarget
        .animate(1)
        .plot(getPointerStartEndCoordinates(newRoot.x, newRoot.y, oldRoot.x, oldRoot.y))
    );
    this.finishSequence(false);
    this.showLine(newRoot.leftLineTarget);
  }

  public updateAndUnhighlightBST(
    root: HandWrittenAVLNode,
    unhighlightRoot: HandWrittenAVLNode = root
  ): void {
    this.updateNodesRecursive(root);
    this.updateLinesRecursive(root);
    this.unhighlightLinesRecursive(unhighlightRoot);
    this.unhighlightNodesRecursive(unhighlightRoot);
  }
}
