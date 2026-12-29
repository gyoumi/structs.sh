import { type Element, SVG, type Svg, type Text } from '@svgdotjs/svg.js';
import { type Side, SIDES } from '@/Services/compiler/treeShape';
import GraphicalBSTNode from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalBSTNode';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import {
  type TreeNodeDrawing,
  treeNodeFontSize,
} from '@/visualiser-src/common/GenericGraphicalTreeNode';
import { getPointerStartEndCoordinates } from '@/visualiser-src/common/helpers';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { writeNodeLabel } from '../Util/fitLabel';
import type { DrawnTrees } from './drawTrees';
import ForestAnimationProducer from './ForestAnimationProducer';
import { type NameSpot, nameSpots } from './nameSpots';

type Spot = { x: number; y: number };

type Links = Record<Side, string | null>;

type GraphicalNode = { drawing: TreeNodeDrawing; label: string; links: Links };

type GraphicalName = { text: Text; spot: NameSpot };

const NO_TREES: DrawnTrees = { nodes: [], edges: [], names: [] };

const isSameSpot = (a: Spot, b: Spot) => a.x === b.x && a.y === b.y;

const lineOf = (drawing: TreeNodeDrawing, side: Side) =>
  side === 'left' ? drawing.leftLineTarget : drawing.rightLineTarget;

const shapesOf = (drawing: TreeNodeDrawing): Element[] => [
  drawing.nodeTarget,
  drawing.textTarget,
  drawing.leftLineTarget,
  drawing.rightLineTarget,
  drawing.leftArrowTarget,
  drawing.rightArrowTarget,
];

const linksByNode = ({ nodes, edges }: DrawnTrees) => {
  const links = new Map<string, Links>(nodes.map(({ key }) => [key, { left: null, right: null }]));
  edges.forEach(({ from, side, to }) => {
    links.get(from)![side] = to;
  });
  return links;
};

const writeLabel = ({ nodeTarget, textTarget, x, y }: TreeNodeDrawing, label: string) =>
  writeNodeLabel({ circle: nodeTarget, text: textTarget, x, y }, label, treeNodeFontSize);

const createName = (name: string): Text =>
  (SVG(getCanvasTarget().canvas) as Svg)
    .plain(name)
    .font({ family: canvasTheme.fontFamily, size: 18, weight: 600, anchor: 'middle' })
    .fill(canvasTheme.pointerLabelColor)
    .opacity(0);

/** Draws a program's trees into the current canvas target, and plays from each step to the next. */
export class GraphicalForest {
  private readonly controller = new VisualiserController();

  private trees = NO_TREES;

  private readonly nodes = new Map<string, GraphicalNode>();

  private readonly names = new Map<string, GraphicalName>();

  private leaving: Element[] = [];

  /** Plays from what's drawn to `trees`. Undefined is the same as no trees. */
  public show(trees: DrawnTrees = NO_TREES): void {
    this.finish();
    const producer = new ForestAnimationProducer();
    const spotsBefore = this.spots();
    this.trees = trees;
    this.freeNodes(producer);
    this.placeNodes(producer);
    this.placeEdges(producer, spotsBefore);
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
    this.names.forEach(({ text }) => text.remove());
    this.nodes.clear();
    this.names.clear();
    this.show(this.trees);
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

  private freeNodes(producer: ForestAnimationProducer): void {
    const kept = new Set(this.trees.nodes.map(({ key }) => key));
    this.nodes.forEach(({ drawing }, key) => {
      if (kept.has(key)) return;
      producer.freeNode(drawing);
      // It's see-through but still there until the next step, and mustn't show its value on hover.
      drawing.nodeTarget.attr('pointer-events', 'none');
      this.leaving.push(...shapesOf(drawing));
      this.nodes.delete(key);
    });
  }

  private placeNodes(producer: ForestAnimationProducer): void {
    this.trees.nodes.forEach(({ key, label, x, y }) => {
      const node = this.nodes.get(key);
      if (node === undefined) {
        const drawing = Object.assign(GraphicalBSTNode.drawing(label), { x, y });
        writeLabel(drawing, label);
        producer.createNode(drawing);
        this.nodes.set(key, { drawing, label, links: { left: null, right: null } });
        return;
      }
      if (node.label !== label) {
        writeLabel(node.drawing, label);
        node.label = label;
      }
      if (!isSameSpot(node.drawing, { x, y })) {
        producer.updateNode(node.drawing, x, y);
        Object.assign(node.drawing, { x, y });
      }
    });
  }

  private placeEdges(producer: ForestAnimationProducer, spotsBefore: Map<string, Spot>): void {
    const links = linksByNode(this.trees);
    const spotNow = (key: string) => this.nodes.get(key)?.drawing ?? spotsBefore.get(key)!;
    const spotBefore = (key: string) => spotsBefore.get(key) ?? spotNow(key);
    this.nodes.forEach((node, key) => {
      SIDES.forEach((side) => {
        const before = node.links[side];
        const after = links.get(key)![side];
        const from = before ?? after;
        const to = after ?? before;
        if (from === null || to === null) return;

        const line = lineOf(node.drawing, side);
        if (before === null) {
          const [start, end] = [spotBefore(key), spotBefore(to)];
          line.plot(getPointerStartEndCoordinates(start.x, start.y, end.x, end.y));
          producer.showLine(line);
        }
        if (after === null) producer.hideLine(line);
        const moved =
          !isSameSpot(spotBefore(key), spotNow(key)) || !isSameSpot(spotBefore(from), spotNow(to));
        if (moved) producer.updateLine(line, spotNow(key), spotNow(to));
      });
      node.links = links.get(key)!;
    });
  }

  private placeNames(producer: ForestAnimationProducer): void {
    const shown = new Set(this.trees.names.flatMap(({ names }) => names));
    this.names.forEach(({ text }, name) => {
      if (shown.has(name)) return;
      producer.hideName(text);
      this.leaving.push(text);
      this.names.delete(name);
    });

    const created = new Map(
      [...shown].filter((name) => !this.names.has(name)).map((name) => [name, createName(name)])
    );
    const textOf = (name: string) => created.get(name) ?? this.names.get(name)!.text;
    nameSpots(this.trees, (name) => textOf(name).bbox().width).forEach((spot, name) => {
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
