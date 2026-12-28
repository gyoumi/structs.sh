import type { G } from '@svgdotjs/svg.js';
import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import LinkedListDeleteAnimationProducer from '@/visualiser-src/linked-list-visualiser/animation-producer/LinkedListDeleteAnimationProducer';
import { openChainedTable } from '../c/chainingProgram';
import { openHashTable } from '../c/hashTableProgram';
import type { HashSlot } from '../c/hashTableStep';
import {
  addChainedTable,
  type ChainedTableView,
  drawChainedTable,
} from '../data-structure/ChainedTableCanvas';
import {
  addHashTable,
  drawHashTable,
  type HashBucket,
  type HashTableView,
} from '../data-structure/HashTableCanvas';
import { emptyChains } from '../util/chainedState';
import {
  type ChainedRebuild,
  emptySlots,
  homeOf,
  longestChain,
  type ProbedRebuild,
  type TableState,
} from '../util/tableState';
import ChainingAnimationProducer from './ChainingAnimationProducer';
import HashTableAnimationProducer from './HashTableAnimationProducer';

/** The old table as the switch finds it, in the layout its strategy has. */
type OldTable =
  | { layout: 'row'; view: HashTableView; slots: HashSlot[] }
  | { layout: 'column'; view: ChainedTableView };

const drawOld = (table: TableState, pointerAt = 0): OldTable =>
  table.strategy === 'chaining'
    ? { layout: 'column', view: drawChainedTable(table.chains) }
    : { layout: 'row', view: drawHashTable(table.slots, pointerAt), slots: table.slots };

const groupOf = (bucket: HashBucket): G => bucket.boxTarget.parent() as G;

const fadeBuckets = (producer: AnimationProducer, buckets: HashBucket[], opacity: number): void =>
  buckets.forEach((bucket) =>
    producer.addSequenceAnimation(groupOf(bucket).animate().attr({ opacity }))
  );

/** Fades the old buckets out and `fresh` in, as the layout changes. */
const swapBuckets = (producer: AnimationProducer, old: HashBucket[], fresh: HashBucket[]): void => {
  fresh.forEach((bucket) => groupOf(bucket).opacity(0));
  fadeBuckets(producer, old, 0);
  fadeBuckets(producer, fresh, 1);
};

/** Fades out every chain with the motions `delete` has, in the step `producer` is on. */
const fadeChains = (producer: AnimationProducer, view: ChainedTableView): void => {
  const unlinker = new LinkedListDeleteAnimationProducer();
  view.chains.flat().forEach((node) => unlinker.deleteNode(node));
  view.bucketArrows.forEach((arrow) => unlinker.setHeadToNull(arrow));
  unlinker.currentSequence.forEach((runner) => producer.addSequenceAnimation(runner));
};

const playProbed = (before: TableState, { table, inserts }: ProbedRebuild): AnimationProducer => {
  const home = homeOf(inserts[0].steps);
  const old = drawOld(before, home);
  const [view, slots] =
    old.layout === 'row' ? [old.view, old.slots] : [addHashTable(emptySlots(), home), emptySlots()];
  const producer = new HashTableAnimationProducer(view, slots);
  producer.renderCode(openHashTable(table.strategy).code('insert'));
  if (old.layout === 'row') {
    producer.emptyBuckets();
  } else {
    fadeChains(producer, old.view);
    swapBuckets(producer, old.view.buckets, view.buckets);
  }
  producer.finishSequence(true);
  inserts.forEach(({ steps }, index) => {
    if (index > 0) {
      producer.rest(false);
      producer.parkPointer(homeOf(steps));
    }
    producer.playSteps(steps);
  });
  producer.rest(true);
  return producer;
};

const playChained = (
  before: TableState,
  { table: { chains }, inserts }: ChainedRebuild
): AnimationProducer => {
  const old = drawOld(before);
  const view: ChainedTableView =
    old.layout === 'column'
      ? { ...old.view, chains: old.view.chains.map(() => []) }
      : addChainedTable(emptyChains());
  const operationOn = (key: number) => ({ operation: 'insert', key }) as const;
  const producer = new ChainingAnimationProducer(
    view,
    operationOn(inserts[0].key),
    longestChain(chains)
  );
  producer.renderCode(openChainedTable().code('insert'));
  if (old.layout === 'column') fadeChains(producer, old.view);
  else swapBuckets(producer, old.view.buckets, view.buckets);
  producer.finishSequence(true);
  inserts.forEach(({ key, steps }, index) => {
    if (index > 0) producer.rest(false);
    producer.playSteps(steps, operationOn(key));
  });
  producer.rest(true);
  return producer;
};

/**
 * Draws `before` and plays the switch to the rebuilt table, which has at least one key, as one run:
 * the old keys fade out, each key is inserted, and everything goes back to rest.
 */
export const playRebuild = (
  before: TableState,
  rebuild: ProbedRebuild | ChainedRebuild
): AnimationProducer =>
  rebuild.status === 'chaining' ? playChained(before, rebuild) : playProbed(before, rebuild);
