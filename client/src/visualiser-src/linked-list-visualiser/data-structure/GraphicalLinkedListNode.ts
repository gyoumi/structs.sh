import { SVG, Path, Text, Circle, Svg, Marker } from '@svgdotjs/svg.js';
import {
  shapeAttributes,
  textAttributes,
  pathAttributes,
  nodePathWidth,
  LIST_ENVELOPE_TOP,
  LIST_ENVELOPE_BOTTOM,
  DEFAULT_LIST_ROW,
  type ListRow,
} from '../util/constants';
import { getPointerPath, listNodeFontSize } from '../util/util';
import { actualNodeDiameter, markerLength, pathD } from '../../common/constants';
import { canvasTheme } from '../../common/canvasTheme';
import { getCanvasTarget } from '../../common/canvasTarget';

function addMarker(this: Path, add: Marker) {
  add.path(pathD);
  add.fill(canvasTheme.ink);
  this.attr('markerUnits', 'userSpaceOnUse');
}
export interface ListNodeDrawing {
  boxTarget: Circle;
  numberTarget: Text;
  pointerTarget: Path;
  arrowTarget: Marker;
  x: number;
  y: number;
}

interface SVGData {
  pointerTarget: Path;
  boxTarget: Circle;
  numberTarget: Text;
}

interface GraphicalLinkedListNodeData {
  value: number;
  svgData: SVGData;
}
export default class GraphicalLinkedListNode {
  private _data: GraphicalLinkedListNodeData;

  private _next: GraphicalLinkedListNode | null;

  private _x = 0;

  private _y = 0;

  private constructor(data: GraphicalLinkedListNodeData) {
    this._data = data;
    this._next = null;
  }

  public static newHeadPointer() {
    const { canvas } = getCanvasTarget();
    SVG()
      .rect(1, LIST_ENVELOPE_BOTTOM - LIST_ENVELOPE_TOP)
      .move(actualNodeDiameter / 2, LIST_ENVELOPE_TOP)
      .fill('none')
      .stroke('none')
      .attr({ 'pointer-events': 'none' })
      .addTo(canvas);
    SVG()
      .text('head')
      .attr(textAttributes)
      .opacity(1)
      .attr({ 'font-size': 16, 'font-family': canvasTheme.fontFamily })
      .addTo(canvas);
    return GraphicalLinkedListNode.newHeadArrow(DEFAULT_LIST_ROW);
  }

  /** The hidden arrow to the first node of a list on `row`. */
  public static newHeadArrow(row: ListRow): Path {
    const x = row.x + actualNodeDiameter / 2;
    const arrow = SVG()
      .path()
      .attr(pathAttributes)
      .opacity(0)
      .plot(getPointerPath(x, row.y, x + nodePathWidth, row.y))
      .addTo(getCanvasTarget().canvas);
    arrow.marker('end', markerLength, markerLength, addMarker);
    return arrow;
  }

  /** A hidden node with its circle, label, outgoing path, and arrowhead marker. */
  public static drawing(label: number | string): ListNodeDrawing {
    const canvas = SVG(getCanvasTarget().canvas) as Svg;
    const arrowTarget = canvas
      .marker(markerLength, markerLength, (add: Marker) => {
        add.path(pathD);
      })
      .attr({ markerUnits: 'userSpaceOnUse', fill: canvasTheme.ink });
    const pointerTarget = canvas.path().attr(pathAttributes);
    pointerTarget.marker('end', arrowTarget);
    const boxTarget = canvas.circle().attr(shapeAttributes);
    const numberTarget = canvas
      .text(String(label))
      .attr(textAttributes)
      .attr('font-size', listNodeFontSize(label));
    return { boxTarget, numberTarget, pointerTarget, arrowTarget, x: 0, y: 0 };
  }

  public static from(input: number, row: ListRow = DEFAULT_LIST_ROW) {
    const { boxTarget, numberTarget, pointerTarget } = GraphicalLinkedListNode.drawing(input);
    pointerTarget.plot(getPointerPath(row.x, row.y, row.x + nodePathWidth, row.y));
    return new GraphicalLinkedListNode({
      value: input,
      svgData: {
        numberTarget,
        boxTarget,
        pointerTarget,
      },
    });
  }

  public get data() {
    return this._data;
  }

  public get next(): GraphicalLinkedListNode | null {
    return this._next;
  }

  public set next(next: GraphicalLinkedListNode | null) {
    this._next = next;
  }

  public get value() {
    return this._data.value;
  }

  public get pointerTarget() {
    return this._data.svgData.pointerTarget;
  }

  public get boxTarget() {
    return this._data.svgData.boxTarget;
  }

  public get numberTarget() {
    return this._data.svgData.numberTarget;
  }

  /** Where the node's centre is once every animation produced so far has played. */
  public get x(): number {
    return this._x;
  }

  public get y(): number {
    return this._y;
  }

  /** Records where the node's centre will be once the animation placing it has played. */
  public placeAt(x: number, y: number) {
    this._x = x;
    this._y = y;
  }
}
