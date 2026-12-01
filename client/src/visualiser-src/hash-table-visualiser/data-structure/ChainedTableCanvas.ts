import { Path, SVG, Svg } from '@svgdotjs/svg.js';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import GraphicalLinkedListNode from '@/visualiser-src/linked-list-visualiser/data-structure/GraphicalLinkedListNode';
import { drawPointerMarkers } from '@/visualiser-src/linked-list-visualiser/data-structure/pointerMarkers';
import { nodePathWidth } from '@/visualiser-src/linked-list-visualiser/util/constants';
import { getPointerPath } from '@/visualiser-src/linked-list-visualiser/util/util';
import { bucketPlace, chainNodeCentre, chainRow } from '../util/chainLayout';
import { drawBucket, HashBucket } from './HashTableCanvas';

/** The drawn chained table: a bucket, the arrow from it and the chain's nodes, per bucket. */
export interface ChainedTableView {
  buckets: HashBucket[];
  bucketArrows: Path[];
  chains: GraphicalLinkedListNode[][];
}

/** A linked list node for a key of chain `bucket`, hidden, marked so the chain's parts can be told apart. */
export const newChainNode = (key: number, bucket: number): GraphicalLinkedListNode => {
  const node = GraphicalLinkedListNode.from(key, chainRow(bucket));
  node.boxTarget.attr('data-hash-chain-node', String(bucket));
  node.numberTarget.attr('data-hash-chain-key', String(bucket));
  node.pointerTarget.attr('data-hash-chain-arrow', String(bucket));
  return node;
};

const drawChain = (keys: readonly number[], bucket: number): GraphicalLinkedListNode[] => {
  const nodes = keys.map((key) => newChainNode(key, bucket));
  nodes.forEach((node, position) => {
    const [cx, cy] = chainNodeCentre(bucket, position);
    node.placeAt(cx, cy);
    node.boxTarget.cx(cx).cy(cy).opacity(1);
    node.numberTarget.cx(cx).cy(cy).opacity(1);
    node.pointerTarget
      .plot(getPointerPath(cx, cy, cx + nodePathWidth, cy))
      .opacity(position < nodes.length - 1 ? 1 : 0);
    if (position > 0) nodes[position - 1].next = node;
  });
  return nodes;
};

/** Clears the canvas and draws `chains` as a still table: buckets in a column, each chain running right. */
export const drawChainedTable = (chains: readonly (readonly number[])[]): ChainedTableView => {
  const canvas = SVG(getCanvasTarget().canvas) as Svg;
  canvas.clear();
  const buckets = chains.map((_, bucket) =>
    drawBucket(canvas, { kind: 'empty' }, bucket, bucketPlace(bucket))
  );
  const bucketArrows = chains.map((chain, bucket) =>
    GraphicalLinkedListNode.newArrow(chainRow(bucket))
      .attr('data-hash-bucket-arrow', String(bucket))
      .opacity(chain.length > 0 ? 1 : 0)
  );
  const drawn = chains.map((chain, bucket) => drawChain(chain, bucket));
  drawPointerMarkers();
  return { buckets, bucketArrows, chains: drawn };
};
