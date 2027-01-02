import { G, Marker, Path, Polygon, Rect, SVG, Svg, Text } from '@svgdotjs/svg.js';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { markerLength, pathD } from '@/visualiser-src/common/constants';
import { lineStyle, nodeStyle, nodeWidth, textStyle } from '@/visualiser-src/common/settings';
import GraphicalSortsElement from '@/visualiser-src/sorting-visualiser/data-structure/GraphicalSortsElement';
import { textAttributes, textCy } from '@/visualiser-src/sorting-visualiser/util/constants';
import { getCx, getX } from '@/visualiser-src/sorting-visualiser/util/helpers';
import type { HashSlot } from '../c/hashTableStep';
import { bucketTop, wrapPath } from '../util/layout';

const TOMBSTONE_DASH = '6 4';
const TOMBSTONE_TEXT_OPACITY = 0.75;

/** One drawn bucket: its box and the key inside it, as sorting's producers highlight them. */
export interface HashBucket {
  boxTarget: Rect;
  numberTarget: Text;
}

/** Where a bucket's box (top left) and its number (centre) are drawn. */
export interface BucketLayout {
  x: number;
  y: number;
  labelCx: number;
  labelCy: number;
  /** The number's font size, when it isn't sorting's index size. */
  labelFontSize?: string;
}

/** A bucket's place in the row that a probed table is drawn as. */
const rowBucketLayout = (index: number): BucketLayout => ({
  x: getX(index),
  y: bucketTop,
  labelCx: getCx(index),
  labelCy: textCy,
});

/** The drawn table: buckets, wrap cue and probe pointer. */
export interface HashTableView {
  buckets: HashBucket[];
  wrap: G;
  pointer: Polygon;
}

/** What a bucket's key text says for a slot, its font size, and the bucket's border dash. */
export interface KeyLook {
  label: string;
  fontSize: string | null;
  dash: string | null;
}

/** `DEL` takes the bucket number's text attributes, which leave the font size alone, so it fits. */
export const keyLook = (slot: HashSlot): KeyLook => {
  switch (slot.kind) {
    case 'occupied':
      return { label: String(slot.key), fontSize: textStyle['font-size'], dash: null };
    case 'tombstone':
      return { label: 'DEL', fontSize: null, dash: TOMBSTONE_DASH };
    case 'empty':
      return { label: '', fontSize: textStyle['font-size'], dash: null };
    default:
      return slot satisfies never;
  }
};

/** The key text's fill opacity: a `DEL` at rest is muted, anything highlighted is full. */
export const keyOpacity = (kind: HashSlot['kind'], highlighted: boolean): number =>
  kind === 'tombstone' && !highlighted ? TOMBSTONE_TEXT_OPACITY : 1;

export const drawBucket = (
  canvas: Svg,
  slot: HashSlot,
  index: number,
  layout: BucketLayout = rowBucketLayout(index)
): HashBucket => {
  const group = canvas.group().attr('data-hash-slot', String(index));
  const look = keyLook(slot);
  const boxTarget = group
    .rect(nodeWidth, nodeWidth)
    .attr(nodeStyle)
    .attr({ x: layout.x, y: layout.y, opacity: 1, 'data-hash-box': '' });
  if (look.dash) boxTarget.attr('stroke-dasharray', look.dash);
  const numberTarget = group
    .plain(look.label)
    .attr(textStyle)
    .attr({
      x: layout.x + nodeWidth / 2,
      y: layout.y + nodeWidth / 2,
      opacity: 1,
      'fill-opacity': keyOpacity(slot.kind, false),
      'data-hash-value': '',
    })
    .attr('font-size', look.fontSize);
  group
    .text(String(index))
    .attr(textAttributes)
    .attr({ opacity: 1, 'data-hash-index': '' })
    .attr(layout.labelFontSize ? { 'font-size': layout.labelFontSize } : {})
    .cx(layout.labelCx)
    .cy(layout.labelCy);
  return { boxTarget, numberTarget };
};

function addArrowhead(this: Path, add: Marker) {
  add.path(pathD);
  add.fill(canvasTheme.pointer);
  this.attr('markerUnits', 'userSpaceOnUse');
}

const drawWrap = (canvas: Svg): G => {
  const wrap = canvas.group().attr('data-hash-wrap', '').opacity(0);
  wrap
    .path(wrapPath())
    .attr(lineStyle)
    .attr({ opacity: 1, stroke: canvasTheme.pointer })
    .fill('none')
    .marker('end', markerLength, markerLength, addArrowhead);
  return wrap;
};

/** Draws `slots` as a still table over what the canvas holds, with the hidden pointer under `pointerAt`. */
export const addHashTable = (slots: readonly HashSlot[], pointerAt = 0): HashTableView => {
  const canvas = SVG(getCanvasTarget().canvas) as Svg;
  const buckets = slots.map((slot, index) => drawBucket(canvas, slot, index));
  const wrap = drawWrap(canvas);
  const pointer = GraphicalSortsElement.pointer(pointerAt, canvasTheme.compare).attr(
    'data-hash-pointer',
    ''
  );
  return { buckets, wrap, pointer };
};

/** Clears the canvas and draws `slots` as a still table, with the hidden pointer under `pointerAt`. */
export const drawHashTable = (slots: readonly HashSlot[], pointerAt = 0): HashTableView => {
  (SVG(getCanvasTarget().canvas) as Svg).clear();
  return addHashTable(slots, pointerAt);
};
