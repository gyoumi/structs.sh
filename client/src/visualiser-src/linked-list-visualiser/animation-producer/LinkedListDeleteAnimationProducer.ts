import { Path } from '@svgdotjs/svg.js';
import LinkedListAnimationProducer from './LinkedListAnimationProducer';
import GraphicalLinkedListNode from '../data-structure/GraphicalLinkedListNode';
import { Style, getPointerPath } from '../util/util';
import { deleteCodeSnippet } from '../util/codeSnippets';
import { canvasTheme } from '../../common/canvasTheme';

// Class that produces SVG.Runners animating linked list operations specific to deleting
export default class LinkedListDeleteAnimationProducer extends LinkedListAnimationProducer {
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

  /** Curves the head arrow over to `next`, from the row's origin or, when given, from `start`. */
  public pointHeadToNext(
    headPointer: Path,
    next: GraphicalLinkedListNode,
    start?: [number, number]
  ) {
    const arc = getPointerPath(this.row.x, this.row.y, next.x, next.y, Style.CURVED);
    const path = start ? arc.replace(/^M [^ ]+/, `M ${start[0]},${start[1]}`) : arc;
    this.addSequenceAnimation(headPointer.animate().plot(path as any));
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
