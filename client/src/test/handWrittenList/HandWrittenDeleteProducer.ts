import type { Path } from '@svgdotjs/svg.js';
import LinkedListAnimationProducer from '@/visualiser-src/linked-list-visualiser/animation-producer/LinkedListAnimationProducer';
import type GraphicalLinkedListNode from '@/visualiser-src/linked-list-visualiser/data-structure/GraphicalLinkedListNode';
import { Style, getPointerPath } from '@/visualiser-src/linked-list-visualiser/util/util';
import { topOffset } from '@/visualiser-src/linked-list-visualiser/util/constants';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import { deleteCodeSnippet } from './codeSnippets';

// LinkedListDeleteAnimationProducer before step 5d (see
// HandWrittenLinkedList.ts), copied unchanged from
// linked-list-visualiser/animation-producer/ at bfd11f07. Copied whole, so
// nothing step 5d removes from LinkedListDeleteAnimationProducer is missed.

export default class HandWrittenDeleteProducer extends LinkedListAnimationProducer {
  public renderDeleteCode() {
    this.renderCode(deleteCodeSnippet);
  }

  public setNextToNull(node: GraphicalLinkedListNode) {
    this.addSequenceAnimation(node.pointerTarget.animate().attr({ opacity: 0 }));
  }

  public setHeadToNull(headPointer: Path) {
    this.addSequenceAnimation(headPointer.animate().attr({ opacity: 0 }));
  }

  public morphNextPointerToArc(node: GraphicalLinkedListNode) {
    this.addSequenceAnimation(
      node.pointerTarget
        .animate()
        .plot(getPointerPath(node.x, node.y, node.next!.x, node.next!.y, Style.CURVED) as any)
    );
  }

  public deleteNode(node: GraphicalLinkedListNode) {
    this.focusOn([node.x, node.y]);
    this.addSequenceAnimation(node.pointerTarget.animate().attr({ opacity: 0 }));
    this.addSequenceAnimation(node.numberTarget.animate().attr({ opacity: 0 }));
    this.addSequenceAnimation(node.boxTarget.animate().attr({ opacity: 0 }));
  }

  public pointHeadToNext(headPointer: Path, next: GraphicalLinkedListNode) {
    this.addSequenceAnimation(
      headPointer.animate().plot(getPointerPath(0, topOffset, next.x, next.y, Style.CURVED) as any)
    );
  }

  public movePointerToNextAndHighlight(pointerId: string, node: GraphicalLinkedListNode): void {
    this.movePointerToNext(pointerId);
    this.highlightNotRightNode(node);
  }

  public movePointerToNextAndHighlightRight(
    pointerId: string,
    node: GraphicalLinkedListNode
  ): void {
    this.highlightRightNode(node);
    this.movePointerToNext(pointerId);
  }

  public initialisePointerAndHighlight(pointerId: string, node: GraphicalLinkedListNode) {
    this.initialisePointer(pointerId);
    this.highlightNotRightNode(node);
  }

  public resetListAndColor(headPointer: Path, head: GraphicalLinkedListNode | null) {
    this.resetList(headPointer, head);
    let curr: GraphicalLinkedListNode | null = head;
    while (curr != null) {
      this.addSequenceAnimation(curr.boxTarget.animate().attr({ stroke: canvasTheme.ink }));
      this.addSequenceAnimation(curr.numberTarget.animate().attr({ fill: canvasTheme.ink }));
      curr = curr.next;
    }
  }
}
