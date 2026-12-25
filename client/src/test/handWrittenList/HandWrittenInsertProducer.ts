import type { Path } from '@svgdotjs/svg.js';
import LinkedListAnimationProducer from '@/visualiser-src/linked-list-visualiser/animation-producer/LinkedListAnimationProducer';
import type GraphicalLinkedListNode from '@/visualiser-src/linked-list-visualiser/data-structure/GraphicalLinkedListNode';
import { insertCodeSnippet } from './codeSnippets';

// LinkedListInsertAnimationProducer before step 5d (see
// HandWrittenLinkedList.ts), copied unchanged from
// linked-list-visualiser/animation-producer/ at bfd11f07. It carries
// resetPointersAndColor and resetListAndColor, which it inherited from
// LinkedListAnimationProducer and step 5d removes from there.

export default class HandWrittenInsertProducer extends LinkedListAnimationProducer {
  public renderInsertCode(): void {
    this.renderCode(insertCodeSnippet);
  }

  /** LinkedListAnimationProducer's own, before step 5d. */
  public resetPointersAndColor(node: GraphicalLinkedListNode) {
    this.resetPointers();
    this.resetColorNode(node);
  }

  /** LinkedListAnimationProducer's own, before step 5d. */
  public resetListAndColor(
    headPointer: Path,
    head: GraphicalLinkedListNode,
    node: GraphicalLinkedListNode
  ) {
    this.resetList(headPointer, head);
    this.resetColorNode(node);
  }
}
