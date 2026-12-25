import type { Path } from '@svgdotjs/svg.js';
import type { DrawnListNode, ListArrow, ListStep, ListTone } from '@/Services/compiler/listSteps';
import GraphicalLinkedListNode from '../data-structure/GraphicalLinkedListNode';
import { CURRENT, PREV } from '../util/constants';
import { Style } from '../util/util';
import LinkedListDeleteAnimationProducer from './LinkedListDeleteAnimationProducer';

/** The list as drawn, such as a GraphicalLinkedList. */
export type DrawnList = {
  head: GraphicalLinkedListNode | null;
  headPointer: Path;
  length: number;
};

/** The variables that have a marker on the canvas. */
const MARKERS = new Map([
  ['curr', CURRENT],
  ['prev', PREV],
]);

type Drawing = Omit<ListStep, 'line'>;

type Spot = Pick<DrawnListNode, 'at' | 'place'>;

const FIRST_ON_ROW: Spot = { at: 'row', place: 0 };

/** Whether every node of `drawing`, with its arrow, is where it is in `last`, the list at rest. */
const isLaidOut = (drawing: Drawing, last: ListStep): boolean => {
  const places = new Map(last.nodes.map(({ key, place }) => [key, place]));
  return drawing.nodes.every(
    ({ key, at, place, next }) => at === 'row' && place === places.get(key) && !next?.curved
  );
};

/** Plays `linkedListSteps`' steps on the drawn list with the linked list page's own motions. */
export default class LinkedListStepAnimationProducer extends LinkedListDeleteAnimationProducer {
  private readonly list: DrawnList;

  private drawn = new Map<string, GraphicalLinkedListNode>();

  /** Where head's arrow was last drawn to, which it still is while hidden. */
  private headDrawnTo: Spot = FIRST_ON_ROW;

  /** Whether this run pointed head's arrow anywhere, which leaves it starting 1 px off where it rests. */
  private headWasPointed = false;

  /** `list` is the list as drawn. It holds the new list once `play` returns. */
  constructor(list: DrawnList) {
    super();
    this.list = list;
  }

  /** Adds one run's steps to the timeline. Can be called again for another run of the same operation. */
  public play(steps: ListStep[]): void {
    const last = steps.at(-1);
    if (last === undefined) return;
    let before = this.matchDrawnNodes(steps[0]);
    this.headDrawnTo = FIRST_ON_ROW;
    this.headWasPointed = false;
    steps.slice(0, -1).forEach((step) => {
      this.markLine(step.line);
      this.playChanges(before, step);
      this.finishSequence();
      before = step;
    });
    this.playLast(before, last);
  }

  /** Keys the drawn nodes by the first step's keys, matching by place, and returns the list at rest. */
  private matchDrawnNodes(first: ListStep): Drawing {
    const row = first.nodes.filter(({ at }) => at === 'row');
    this.drawn = new Map();
    const nodes: DrawnListNode[] = [];
    for (let node = this.list.head; node !== null; node = node.next) {
      const place = nodes.length;
      const key = row.find((drawn) => drawn.place === place)?.key ?? `drawn ${place}`;
      this.drawn.set(key, node);
      nodes.push({ key, value: node.value, at: 'row', place, tone: 'plain', next: null });
    }
    const arrowTo = (place: number): ListArrow | null =>
      place < nodes.length ? { to: nodes[place].key, curved: false } : null;
    return {
      head: arrowTo(0),
      nodes: nodes.map((node) => ({ ...node, next: arrowTo(node.place + 1) })),
      pointers: [],
    };
  }

  private playChanges(before: Drawing, after: Drawing): void {
    const was = new Map(before.nodes.map((node) => [node.key, node]));
    const is = new Map(after.nodes.map((node) => [node.key, node]));
    after.nodes.forEach((node) => {
      if (was.has(node.key)) return;
      const created = GraphicalLinkedListNode.from(node.value);
      this.drawn.set(node.key, created);
      this.addNodeAt(node.place, created, node.place + (node.at === 'row' ? 1 : 2));
    });
    this.linkNodes(after);
    after.nodes.forEach((node) => {
      const old = was.get(node.key);
      if (old !== undefined && old.tone !== node.tone) this.toneNode(node.key, node.tone);
      this.moveNext(node, old?.next ?? null);
    });
    this.moveHead(before.head, after.head, is);
    this.movePointers(before, after);
    before.nodes.forEach(({ key }) => {
      if (!is.has(key)) this.deleteNode(this.node(key));
    });
  }

  private playLast(before: Drawing, last: ListStep): void {
    this.linkNodes(last);
    this.list.head = last.head === null ? null : this.node(last.head.to);
    this.list.length = last.nodes.length;
    this.markLine(last.line);
    this.resetDrawing(before, last);
    this.finishSequence();
  }

  /**
   * Turns the list plain, and lays it out if anything is out of place. A
   * deletion fades the first node twice, as the page's own does, which puts its
   * colour a little off that of a single fade.
   */
  private resetDrawing(before: Drawing, last: ListStep): void {
    const { headPointer, head } = this.list;
    const freedAny = this.drawn.size > last.nodes.length;
    if (freedAny) {
      this.resetListAndColor(headPointer, head);
      return;
    }
    const coloured = before.nodes.filter(({ tone }) => tone !== 'plain');
    if (!this.headWasPointed && isLaidOut(before, last)) {
      this.resetPointers();
      coloured.forEach(({ key }) => this.resetColorNode(this.node(key)));
      return;
    }
    this.resetList(headPointer, head);
    coloured
      .filter(({ key }) => key !== last.head?.to)
      .forEach(({ key }) => this.resetColorNode(this.node(key)));
  }

  private markLine(line: number): void {
    if (!this.highlightedLines.includes(line)) this.highlightCode(line);
  }

  /** Gives every drawn node the link its arrow shows. */
  private linkNodes({ nodes }: Drawing): void {
    nodes.forEach(({ key, next }) => {
      this.node(key).next = next === null ? null : this.node(next.to);
    });
  }

  private node(key: string): GraphicalLinkedListNode {
    return this.drawn.get(key)!;
  }

  private toneNode(key: string, tone: ListTone): void {
    switch (tone) {
      case 'plain':
        this.removeHighlightNode(this.node(key));
        return;
      case 'lit':
        this.highlightRightNode(this.node(key));
        return;
      case 'red':
        this.highlightNotRightNode(this.node(key));
        return;
      default:
        tone satisfies never;
    }
  }

  private moveNext({ key, at, next }: DrawnListNode, old: ListArrow | null): void {
    if (old?.to === next?.to) return;
    const node = this.node(key);
    if (next === null) this.setNextToNull(node);
    else if (old === null && at === 'below') this.insertedNodePointToNext(node);
    else if (old === null) this.linkLastToNew(node, next.curved ? Style.CURVED : Style.STRAIGHT);
    else if (next.curved) this.morphNextPointerToArc(node);
    else this.pointToInsertedNode(node);
  }

  private moveHead(
    old: ListArrow | null,
    head: ListArrow | null,
    nodes: ReadonlyMap<string, DrawnListNode>
  ): void {
    if (old?.to === head?.to) return;
    const { headPointer } = this.list;
    if (head === null) {
      this.setHeadToNull(headPointer);
      return;
    }
    const spot = nodes.get(head.to) ?? FIRST_ON_ROW;
    const wasThere = spot.at === this.headDrawnTo.at && spot.place === this.headDrawnTo.place;
    this.headDrawnTo = spot;
    if (old === null) this.initialiseHead(headPointer);
    if (old === null && wasThere) return;
    this.headWasPointed = true;
    if (head.curved) this.pointHeadToNext(headPointer, this.node(head.to));
    else this.pointHeadToPrependedNode(headPointer, this.node(head.to));
  }

  private movePointers(before: Drawing, after: Drawing): void {
    after.pointers.forEach(({ name, place }) => {
      const marker = MARKERS.get(name);
      const old = before.pointers.find((pointer) => pointer.name === name);
      if (marker === undefined || old?.place === place) return;
      if (old === undefined) this.initialisePointer(marker);
      else this.movePointerToNext(marker);
    });
  }
}
