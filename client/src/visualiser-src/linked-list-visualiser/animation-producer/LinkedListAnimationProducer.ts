import { SVG, Path, Element } from '@svgdotjs/svg.js';
import {
  topOffset,
  nodePathWidth,
  insertedNodeTopOffset,
  CURRENT,
  PREV,
  DEFAULT_LIST_ROW,
  type ListRow,
} from '../util/constants';
import { actualNodeDiameter, nodeDiameter } from '../../common/constants';
import AnimationProducer, { DrawingBounds } from '../../common/AnimationProducer';
import { getCanvasTarget } from '../../common/canvasTarget';
import GraphicalLinkedListNode, {
  type ListNodeDrawing,
} from '../data-structure/GraphicalLinkedListNode';
import { cubicPath, type CubicCurve, getPointerPath, type Point, Style } from '../util/util';
import { canvasTheme } from '../../common/canvasTheme';

/** Where a node created at `index` of a list that is `length` long once it holds the node first appears. */
const newNodePosition = (index: number, length: number): [number, number] =>
  index < length - 1
    ? [index * nodePathWidth + (3 * actualNodeDiameter) / 2, insertedNodeTopOffset]
    : [length * nodePathWidth + actualNodeDiameter / 2, topOffset];

/** Where the node at `index` of the list sits once the list is laid out. */
const nodePosition = (index: number): [number, number] => [
  (index + 1) * nodePathWidth + actualNodeDiameter / 2,
  topOffset,
];

// Class that produces SVG.Runners animating general linked list operations
export default class LinkedListAnimationProducer extends AnimationProducer {
  protected row: ListRow = DEFAULT_LIST_ROW;

  private pointerIndexes = new Map<string, number>();

  private targetBounds: DrawingBounds | null = null;

  private focusBounds: DrawingBounds | null = null;

  /** Draws and moves everything from here on on `row`, and not on the linked list page's. */
  public setRow(row: ListRow): void {
    this.row = row;
  }

  private onRow([x, y]: [number, number]): [number, number] {
    return [x + this.row.x, y + this.row.y - topOffset];
  }

  /** Records the drawing bounds upcoming steps need visible so the stage can zoom out before a node appears. */
  public setTargetBounds(bounds: DrawingBounds | null): void {
    this.targetBounds = bounds;
  }

  protected get stepBounds(): DrawingBounds | null {
    return this.targetBounds;
  }

  protected get stepFocus(): DrawingBounds | null {
    return this.focusBounds;
  }

  /** Names the node centred at (`cx`, `cy`) as the one the next steps work on. */
  protected focusOn([cx, cy]: [number, number]): void {
    const r = actualNodeDiameter / 2;
    this.focusBounds = { x: cx - r, y: cy - r, width: 2 * r, height: 2 * r };
  }

  protected pointer(pointerId: string): Element {
    return SVG(getCanvasTarget().canvas).findOne(pointerId) as Element;
  }

  public createNodeAt(index: number, newNode: GraphicalLinkedListNode, length: number) {
    const [cx, cy] = this.onRow(newNodePosition(index, length));
    this.focusOn([cx, cy]);
    newNode.boxTarget.cx(cx).cy(cy);
    newNode.numberTarget.cx(cx).cy(cy);
    newNode.placeAt(cx, cy);
    this.addSequenceAnimation(newNode.boxTarget.animate().attr({ opacity: 1 }));
    this.addSequenceAnimation(newNode.numberTarget.animate().attr({ opacity: 1 }));
  }

  public addNodeAt(index: number, newNode: GraphicalLinkedListNode, length: number) {
    this.createNodeAt(index, newNode, length);
    this.highlightRightNode(newNode);
  }

  public highlightRightNode(node: GraphicalLinkedListNode) {
    this.addSequenceAnimation(node.boxTarget.animate().attr({ stroke: canvasTheme.accent }));
    this.addSequenceAnimation(node.numberTarget.animate().attr({ fill: canvasTheme.accent }));
  }

  public highlightNotRightNode(node: GraphicalLinkedListNode) {
    this.addSequenceAnimation(node.boxTarget.animate().attr({ stroke: canvasTheme.danger }));
    this.addSequenceAnimation(node.numberTarget.animate().attr({ fill: canvasTheme.danger }));
  }

  public removeHighlightNode(node: GraphicalLinkedListNode) {
    this.addSequenceAnimation(node.boxTarget.animate().attr({ stroke: canvasTheme.ink }));
    this.addSequenceAnimation(node.numberTarget.animate().attr({ fill: canvasTheme.ink }));
  }

  public initialisePointer(pointerId: string) {
    const pointerSvg = this.pointer(pointerId);
    this.pointerIndexes.set(pointerId, 0);
    const [cx, cy] = this.onRow(nodePosition(0));
    if (pointerId === CURRENT) this.focusOn([cx, cy]);
    this.addSequenceAnimation(
      pointerSvg
        .animate(1)
        .cx(cx)
        .y(cy + actualNodeDiameter / 2)
    );
    this.addSequenceAnimation(pointerSvg.animate().attr({ opacity: 1 }));
  }

  public movePointerToNext(pointerId: string) {
    const index = (this.pointerIndexes.get(pointerId) ?? 0) + 1;
    this.pointerIndexes.set(pointerId, index);
    const [cx, cy] = this.onRow(nodePosition(index));
    if (pointerId === CURRENT) this.focusOn([cx, cy]);
    this.addSequenceAnimation(
      this.pointer(pointerId)
        .animate()
        .cx(cx)
        .y(cy + actualNodeDiameter / 2)
    );
  }

  public resetPointers() {
    this.addSequenceAnimation(this.pointer(CURRENT).animate().attr({ opacity: 0 }));
    this.addSequenceAnimation(this.pointer(PREV).animate().attr({ opacity: 0 }));
  }

  public resetColorNode(head: GraphicalLinkedListNode) {
    this.addSequenceAnimation(head.boxTarget.animate().attr({ stroke: canvasTheme.ink }));
    this.addSequenceAnimation(head.numberTarget.animate().attr({ fill: canvasTheme.ink }));
  }

  public resetPositioning(headPointer: Path, head: GraphicalLinkedListNode | null) {
    let curr: GraphicalLinkedListNode | null = head;
    let index: number = 0;
    const [headX, headY] = this.onRow(nodePosition(-1));
    this.addSequenceAnimation(
      headPointer.animate().plot(getPointerPath(headX, headY, headX + nodePathWidth, headY) as any)
    );
    while (curr !== null) {
      const [cx, cy] = this.onRow(nodePosition(index));
      curr.placeAt(cx, cy);
      this.addSequenceAnimation(curr.boxTarget.animate().cx(cx).cy(cy));
      this.addSequenceAnimation(curr.numberTarget.animate().cx(cx).cy(cy));
      this.addSequenceAnimation(
        curr.pointerTarget.animate().plot(getPointerPath(cx, cy, cx + nodePathWidth, cy) as any)
      );
      index += 1;
      curr = curr.next;
    }
    if (head !== null) this.resetColorNode(head);
  }

  public resetList(headPointer: Path, head: GraphicalLinkedListNode | null) {
    this.resetPointers();
    this.resetPositioning(headPointer, head);
  }

  // Precondition: newHead's next pointer will never be null
  public newHeadPointToOldHead(newHead: GraphicalLinkedListNode) {
    this.showPointer(newHead);
  }

  public pointHeadToPrependedNode(head: Path, newHead: GraphicalLinkedListNode) {
    const [x, y] = this.onRow([nodeDiameter / 2, topOffset]);
    this.addSequenceAnimation(
      head.animate().plot(getPointerPath(x, y, newHead.x, newHead.y) as any)
    );
  }

  public initialiseHead(headPointer: Path) {
    this.addSequenceAnimation(headPointer.animate().attr({ opacity: 1 }));
  }

  // Precondition: last's next pointer will never be null
  public linkLastToNew(last: GraphicalLinkedListNode, style: Style = Style.STRAIGHT) {
    this.focusOn([last.next!.x, last.next!.y]);
    this.showPointer(last, style);
  }

  public insertedNodePointToNext(newNode: GraphicalLinkedListNode) {
    this.focusOn([newNode.x, newNode.y]);
    if (newNode.next !== null) this.showPointer(newNode);
  }

  public pointToInsertedNode(node: GraphicalLinkedListNode) {
    this.addSequenceAnimation(
      node.pointerTarget
        .animate()
        .plot(getPointerPath(node.x, node.y, node.next!.x, node.next!.y) as any)
    );
  }

  public createNodeAtSpot(node: ListNodeDrawing, { x, y }: Point): void {
    node.boxTarget.cx(x).cy(y);
    node.numberTarget.cx(x).cy(y);
    node.x = x;
    node.y = y;
    this.addSequenceAnimation(node.boxTarget.animate().attr({ opacity: 1 }));
    this.addSequenceAnimation(node.numberTarget.animate().attr({ opacity: 1 }));
  }

  public moveNodeTo(node: ListNodeDrawing, { x, y }: Point): void {
    node.x = x;
    node.y = y;
    this.addSequenceAnimation(node.boxTarget.animate().cx(x).cy(y));
    this.addSequenceAnimation(node.numberTarget.animate().cx(x).cy(y));
  }

  public freeNodeDrawing(node: ListNodeDrawing): void {
    this.addSequenceAnimation(node.boxTarget.animate().attr({ opacity: 0 }));
    this.addSequenceAnimation(node.numberTarget.animate().attr({ opacity: 0 }));
    this.addSequenceAnimation(node.pointerTarget.animate().attr({ opacity: 0 }));
  }

  public showArrow(path: Path, curve: CubicCurve): void {
    path.plot(cubicPath(curve));
    this.addSequenceAnimation(path.animate().attr({ opacity: 1 }));
  }

  public moveArrow(path: Path, curve: CubicCurve): void {
    this.addSequenceAnimation(path.animate().plot(cubicPath(curve) as any));
  }

  public hideArrow(path: Path): void {
    this.addSequenceAnimation(path.animate().attr({ opacity: 0 }));
  }

  private showPointer(node: GraphicalLinkedListNode, style: Style = Style.STRAIGHT) {
    const path = getPointerPath(node.x, node.y, node.next!.x, node.next!.y, style) as any;
    this.addSequenceAnimation(node.pointerTarget.animate(1).plot(path));
    this.addSequenceAnimation(node.pointerTarget.animate().attr({ opacity: 1 }));
  }
}
