import type { Element, G, Text } from '@svgdotjs/svg.js';
import GraphicalLinkedListNode, {
  type ListNodeDrawing,
} from '@/visualiser-src/linked-list-visualiser/data-structure/GraphicalLinkedListNode';
import {
  createPointerArrow,
  createPointerLabel,
} from '@/visualiser-src/linked-list-visualiser/data-structure/pointerMarkers';
import { listNodeFontSize } from '@/visualiser-src/linked-list-visualiser/util/util';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import type { DrawnLists } from './drawLists';
import type { Curve, Spot } from './listArrows';
import ListAnimationProducer, { markerTranslate } from './ListAnimationProducer';
import { listNameSpots, type NameSpot } from './listNameSpots';

type DrawnArrow = { to: string; curve: Curve };

type GraphicalNode = { drawing: ListNodeDrawing; label: string; arrow: DrawnArrow | null };

type GraphicalMarker = { group: G; spot: Spot };

type GraphicalName = { text: Text; spot: NameSpot };

const NO_LISTS: DrawnLists = { nodes: [], arrows: [], names: [] };

const isSameSpot = (a: Spot, b: Spot) => a.x === b.x && a.y === b.y;

const isSameCurve = (a: Curve, b: Curve) => a.every((pt, i) => isSameSpot(pt, b[i]));

const shift = (pt: Spot, delta: Spot): Spot => ({ x: pt.x + delta.x, y: pt.y + delta.y });

const shapesOf = (drawing: ListNodeDrawing): Element[] => [
  drawing.boxTarget,
  drawing.numberTarget,
  drawing.pointerTarget,
  drawing.arrowTarget,
];

const writeLabel = ({ numberTarget, x, y }: ListNodeDrawing, label: string) => {
  numberTarget.text(label).attr('font-size', listNodeFontSize(label));
  numberTarget.cx(x).cy(y);
};

/** Draws a program's linked lists into the current canvas target, and plays from each step to the next. */
export class GraphicalLists {
  private readonly controller = new VisualiserController();

  private lists = NO_LISTS;

  private readonly nodes = new Map<string, GraphicalNode>();

  private readonly markers = new Map<string, GraphicalMarker>();

  private readonly names = new Map<string, GraphicalName>();

  private leaving: Element[] = [];

  /** Plays from what's drawn to `lists`. Undefined is the same as no lists. */
  public show(lists: DrawnLists = NO_LISTS): void {
    this.finish();
    const producer = new ListAnimationProducer();
    const spotsBefore = this.spots();
    this.lists = lists;
    this.freeNodes(producer);
    this.placeNodes(producer);
    this.placeArrows(producer, spotsBefore);
    this.placeMarkers(producer);
    this.placeNames(producer);
    producer.finishSequence();
    this.controller.constructTimeline(producer, () => {});
  }

  /** Ends any motion that's running, with everything where it was going. */
  public finish(): void {
    this.controller.finish();
    this.leaving.forEach((shape) => shape.remove());
    this.leaving = [];
  }

  /** Draws the last step shown from nothing, with no motion, in the current theme. */
  public redraw(): void {
    this.finish();
    this.nodes.forEach(({ drawing }) => shapesOf(drawing).forEach((shape) => shape.remove()));
    this.markers.forEach(({ group }) => group.remove());
    this.names.forEach(({ text }) => text.remove());
    this.nodes.clear();
    this.markers.clear();
    this.names.clear();
    this.show(this.lists);
    this.finish();
  }

  private spots(): Map<string, Spot> {
    return new Map(
      [...this.nodes].map(
        ([
          key,
          {
            drawing: { x, y },
          },
        ]) => [key, { x, y }]
      )
    );
  }

  private freeNodes(producer: ListAnimationProducer): void {
    const kept = new Set(this.lists.nodes.map(({ key }) => key));
    this.nodes.forEach(({ drawing }, key) => {
      if (kept.has(key)) return;
      producer.freeNodeDrawing(drawing);
      this.leaving.push(...shapesOf(drawing));
      this.nodes.delete(key);
    });
  }

  private placeNodes(producer: ListAnimationProducer): void {
    this.lists.nodes.forEach(({ key, label, x, y }) => {
      const node = this.nodes.get(key);
      if (node === undefined) {
        const drawing = GraphicalLinkedListNode.drawing(label);
        producer.createNodeAtSpot(drawing, { x, y });
        this.nodes.set(key, { drawing, label, arrow: null });
        return;
      }
      if (node.label !== label) {
        writeLabel(node.drawing, label);
        node.label = label;
      }
      if (!isSameSpot(node.drawing, { x, y })) {
        producer.moveNodeTo(node.drawing, { x, y });
      }
    });
  }

  private placeArrows(producer: ListAnimationProducer, spotsBefore: Map<string, Spot>): void {
    const arrowsByFrom = new Map(this.lists.arrows.map((arrow) => [arrow.from, arrow]));
    const deltaOf = (key: string): Spot => {
      const before = spotsBefore.get(key);
      const now = this.nodes.get(key)?.drawing;
      if (before === undefined || now === undefined) return { x: 0, y: 0 };
      return { x: before.x - now.x, y: before.y - now.y };
    };

    this.nodes.forEach((node, key) => {
      const before = node.arrow;
      const after = arrowsByFrom.get(key) ?? null;

      if (before === null && after === null) return;

      if (before === null && after !== null) {
        const dFrom = deltaOf(key);
        const dTo = deltaOf(after.to);
        const [p0, p1, p2, p3] = after.curve;
        const startCurve: Curve = [
          shift(p0, dFrom),
          shift(p1, dFrom),
          shift(p2, dTo),
          shift(p3, dTo),
        ];
        producer.showArrow(node.drawing.pointerTarget, startCurve);
        if (!isSameCurve(startCurve, after.curve)) {
          producer.moveArrow(node.drawing.pointerTarget, after.curve);
        }
        node.arrow = { to: after.to, curve: after.curve };
        return;
      }

      if (after === null) {
        producer.hideArrow(node.drawing.pointerTarget);
        node.arrow = null;
        return;
      }

      if (before !== null && !isSameCurve(before.curve, after.curve)) {
        producer.moveArrow(node.drawing.pointerTarget, after.curve);
      }
      node.arrow = { to: after.to, curve: after.curve };
    });
  }

  private placeMarkers(producer: ListAnimationProducer): void {
    const pointedKeys = new Set(
      this.lists.names.filter(({ names }) => names.length > 0).map(({ key }) => key)
    );
    this.markers.forEach(({ group }, key) => {
      if (pointedKeys.has(key)) return;
      producer.hideMarker(group);
      this.leaving.push(group);
      this.markers.delete(key);
    });

    pointedKeys.forEach((key) => {
      const node = this.nodes.get(key);
      if (node === undefined) return;
      const spot: Spot = { x: node.drawing.x, y: node.drawing.y };
      const drawn = this.markers.get(key);
      if (drawn === undefined) {
        const group = createPointerArrow();
        group.transform(markerTranslate(spot));
        producer.showMarker(group);
        this.markers.set(key, { group, spot });
      } else if (!isSameSpot(drawn.spot, spot)) {
        producer.moveMarker(drawn.group, spot);
        drawn.spot = spot;
      }
    });
  }

  private placeNames(producer: ListAnimationProducer): void {
    const shown = new Set(this.lists.names.flatMap(({ names }) => names));
    this.names.forEach(({ text }, name) => {
      if (shown.has(name)) return;
      producer.hideName(text);
      this.leaving.push(text);
      this.names.delete(name);
    });

    const created = new Map(
      [...shown]
        .filter((name) => !this.names.has(name))
        .map((name) => [name, createPointerLabel(name)])
    );
    const textOf = (name: string) => created.get(name) ?? this.names.get(name)!.text;
    listNameSpots(this.lists, (name) => textOf(name).bbox().width).forEach((spot, name) => {
      const text = textOf(name);
      const drawn = this.names.get(name);
      if (drawn === undefined) {
        text.attr(spot);
        producer.showName(text);
      } else if (!isSameSpot(drawn.spot, spot)) {
        producer.moveName(text, spot);
      }
      this.names.set(name, { text, spot });
    });
  }
}
