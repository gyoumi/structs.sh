import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { actualNodeDiameter } from '@/visualiser-src/common/constants';
import { nodeWidth, textStyle } from '@/visualiser-src/common/settings';
import {
  DEFAULT_LIST_ROW,
  ListRow,
  nodePathWidth,
} from '@/visualiser-src/linked-list-visualiser/util/constants';
import { leftOffset } from '@/visualiser-src/sorting-visualiser/util/constants';
import type { BucketLayout } from '../data-structure/HashTableCanvas';
import { HASH_TABLE_CAPACITY } from './shareEncoding';

const MARKER_DEPTH_BELOW_ROW = 80;
const DELETE_ARC_RISE_ABOVE_ROW = 70;
const ROW_GAP = MARKER_DEPTH_BELOW_ROW + actualNodeDiameter;
const BUCKET_X = leftOffset;
const PADDING = 12;
const LIST_HEAD_CENTRE_OFFSET = actualNodeDiameter / 2;

export const bucketCentre = (bucket: number): [number, number] => [
  BUCKET_X + nodeWidth / 2,
  DEFAULT_LIST_ROW.y + bucket * ROW_GAP,
];

export const chainedBucketLayout = (bucket: number): BucketLayout => {
  const cy = bucketCentre(bucket)[1];
  return {
    x: BUCKET_X,
    y: cy - nodeWidth / 2,
    labelCx: BUCKET_X - nodeWidth / 2,
    labelCy: cy,
    labelFontSize: textStyle['font-size'],
  };
};

export const chainRow = (bucket: number): ListRow => {
  const [cx, cy] = bucketCentre(bucket);
  return { x: cx - LIST_HEAD_CENTRE_OFFSET, y: cy };
};

export const bucketArrowStart = (bucket: number): [number, number] => {
  const [cx, cy] = bucketCentre(bucket);
  return [cx + actualNodeDiameter / 2, cy];
};

export const chainNodeCentre = (bucket: number, position: number): [number, number] => {
  const [cx, cy] = bucketCentre(bucket);
  return [cx + (position + 1) * nodePathWidth, cy];
};

export const chainedTableBounds = (maxChainLength: number): DrawingBounds => {
  const left = BUCKET_X - nodeWidth;
  const right = chainNodeCentre(0, maxChainLength - 1)[0] + actualNodeDiameter / 2;
  const top = bucketCentre(0)[1] - DELETE_ARC_RISE_ABOVE_ROW;
  const bottom = bucketCentre(HASH_TABLE_CAPACITY - 1)[1] + MARKER_DEPTH_BELOW_ROW;
  return {
    x: left - PADDING,
    y: top - PADDING,
    width: right - left + 2 * PADDING,
    height: bottom - top + 2 * PADDING,
  };
};
