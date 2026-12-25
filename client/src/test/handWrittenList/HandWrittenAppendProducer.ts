import LinkedListAnimationProducer from '@/visualiser-src/linked-list-visualiser/animation-producer/LinkedListAnimationProducer';
import type GraphicalLinkedListNode from '@/visualiser-src/linked-list-visualiser/data-structure/GraphicalLinkedListNode';
import { appendCodeSnippet } from './codeSnippets';

// LinkedListAppendAnimationProducer before step 5d (see
// HandWrittenLinkedList.ts), copied unchanged from
// linked-list-visualiser/animation-producer/ at bfd11f07.

export default class HandWrittenAppendProducer extends LinkedListAnimationProducer {
  public renderAppendCode() {
    this.renderCode(appendCodeSnippet);
  }

  public resetPointersAndColor(node: GraphicalLinkedListNode) {
    this.resetPointers();
    this.resetColorNode(node);
  }

  public addNodeAtEnd(newNode: GraphicalLinkedListNode, length: number) {
    // create a new node at the end of the list
    this.createNodeAt(length, newNode, length);
    // then highlight the new node
    this.highlightRightNode(newNode);
  }
}
