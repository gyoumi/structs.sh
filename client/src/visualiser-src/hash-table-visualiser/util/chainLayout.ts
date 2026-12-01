import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { actualNodeDiameter } from '@/visualiser-src/common/constants';
import { nodeWidth, textStyle } from '@/visualiser-src/common/settings';
import {
  DEFAULT_LIST_ROW,
  ListRow,
  nodePathWidth,
} from '@/visualiser-src/linked-list-visualiser/util/constants';
import { leftOffset } from '@/visualiser-src/sorting-visualiser/util/constants';
import { HASH_TABLE_CAPACITY } from './shareEncoding';

/** How far below a node's centre the `curr` and `prev` markers reach. */
const MARKER_DEPTH = 80;
/** How far above a row its delete arc reaches. */
const ARC_RISE = 70;
const ROW_GAP = MARKER_DEPTH + actualNodeDiameter;
const BUCKET_X = leftOffset;
const PADDING = 12;

/** The centre of bucket `bucket`'s box: buckets stand in a column, bucket 0 on the linked list's row. */
export const bucketCentre = (bucket: number): [number, number] => [
  BUCKET_X + nodeWidth / 2,
  DEFAULT_LIST_ROW.y + bucket * ROW_GAP,
];

/** Where bucket `bucket`'s box and its number, left of the box at the node keys' size, are drawn. */
export const bucketPlace = (bucket: number) => {
  const cy = bucketCentre(bucket)[1];
  return {
    x: BUCKET_X,
    y: cy - nodeWidth / 2,
    labelCx: BUCKET_X - nodeWidth / 2,
    labelCy: cy,
    labelFontSize: textStyle['font-size'],
  };
};

/** The list row chain `bucket` is drawn on: its head is the bucket, so the bucket arrow leaves the box. */
export const chainRow = (bucket: number): ListRow => {
  const [cx, cy] = bucketCentre(bucket);
  return { x: cx - actualNodeDiameter / 2, y: cy };
};

/** Where bucket `bucket`'s arrow starts at rest: the box's right edge, level with its centre. */
export const bucketArrowStart = (bucket: number): [number, number] => {
  const [cx, cy] = bucketCentre(bucket);
  return [cx + actualNodeDiameter / 2, cy];
};

/** The centre of node `position` of chain `bucket`. */
export const chainNodeCentre = (bucket: number, position: number): [number, number] => {
  const [cx, cy] = bucketCentre(bucket);
  return [cx + (position + 1) * nodePathWidth, cy];
};

/** Every bucket and number, with room for chains of `longest` nodes, their markers and arcs. */
export const chainTableBounds = (longest: number): DrawingBounds => {
  const left = BUCKET_X - nodeWidth;
  const right = chainNodeCentre(0, longest - 1)[0] + actualNodeDiameter / 2;
  const top = bucketCentre(0)[1] - ARC_RISE;
  const bottom = bucketCentre(HASH_TABLE_CAPACITY - 1)[1] + MARKER_DEPTH;
  return {
    x: left - PADDING,
    y: top - PADDING,
    width: right - left + 2 * PADDING,
    height: bottom - top + 2 * PADDING,
  };
};
