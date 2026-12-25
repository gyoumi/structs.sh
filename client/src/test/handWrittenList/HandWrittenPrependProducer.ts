import LinkedListAnimationProducer from '@/visualiser-src/linked-list-visualiser/animation-producer/LinkedListAnimationProducer';
import type GraphicalLinkedListNode from '@/visualiser-src/linked-list-visualiser/data-structure/GraphicalLinkedListNode';
import { prependCodeSnippet } from './codeSnippets';

// LinkedListPrependAnimationProducer before step 5d (see
// HandWrittenLinkedList.ts), copied unchanged from
// linked-list-visualiser/animation-producer/ at bfd11f07.

export default class HandWrittenPrependProducer extends LinkedListAnimationProducer {
  public renderPrependCode() {
    this.renderCode(prependCodeSnippet);
  }

  public addNodeFront(newNode: GraphicalLinkedListNode, length: number) {
    // create a new node at the end of the list
    this.createNodeAt(0, newNode, length);
    // then highlight the new node
    this.highlightRightNode(newNode);
  }
}
