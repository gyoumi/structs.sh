import LinkedListAnimationProducer from '@/visualiser-src/linked-list-visualiser/animation-producer/LinkedListAnimationProducer';
import type GraphicalLinkedListNode from '@/visualiser-src/linked-list-visualiser/data-structure/GraphicalLinkedListNode';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import { searchCodeSnippet } from './codeSnippets';

// LinkedListSearchAnimationProducer before step 5d (see
// HandWrittenLinkedList.ts), copied unchanged from
// linked-list-visualiser/animation-producer/ at bfd11f07.

export default class HandWrittenSearchProducer extends LinkedListAnimationProducer {
  public renderSearchCode() {
    this.renderCode(searchCodeSnippet);
  }

  public indicateFound(node: GraphicalLinkedListNode) {
    this.highlightRightNode(node);
  }

  public indicateNotFound(node: GraphicalLinkedListNode) {
    this.highlightNotRightNode(node);
  }

  public resetPointersAndColor(head: GraphicalLinkedListNode) {
    this.resetPointers();
    let curr: GraphicalLinkedListNode | null = head;
    while (curr != null) {
      this.addSequenceAnimation(curr.boxTarget.animate().attr({ stroke: canvasTheme.ink }));
      this.addSequenceAnimation(curr.numberTarget.animate().attr({ fill: canvasTheme.ink }));
      curr = curr.next;
    }
  }
}
