import type { ChainStep, HashOp } from '@/Services/challenges/challenges';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import LinkedListDeleteAnimationProducer from '@/visualiser-src/linked-list-visualiser/animation-producer/LinkedListDeleteAnimationProducer';
import type GraphicalLinkedListNode from '@/visualiser-src/linked-list-visualiser/data-structure/GraphicalLinkedListNode';
import { CURRENT, PREV } from '@/visualiser-src/linked-list-visualiser/util/constants';
import { highlightBoxedItem } from '@/visualiser-src/sorting-visualiser/animation-producer/SortsAnimationProducer';
import { ChainedTableView, newChainNode } from '../data-structure/ChainedTableCanvas';
import { CHAIN_FREE_LINE, chainLineForStep, chainSnippetFor } from '../util/chainCode';
import { bucketArrowStart, bucketCentre, chainRow, chainTableBounds } from '../util/chainLayout';

type EndingStep = Extract<ChainStep, { kind: 'found' | 'alreadyPresent' | 'append' | 'notFound' }>;

/** Whether `step` ends an operation without unlinking, so the chain settles after it. */
const endsOperation = (step: ChainStep): step is EndingStep =>
  step.kind === 'found' ||
  step.kind === 'alreadyPresent' ||
  step.kind === 'append' ||
  step.kind === 'notFound';

/**
 * Plays one separate-chaining operation's `ChainStep` log over a drawn chained table, with v1's
 * bucket highlights and the linked list's nodes, arrows, `curr` and `prev` and motions.
 */
export default class ChainingAnimationProducer extends LinkedListDeleteAnimationProducer {
  public constructor(
    private readonly view: ChainedTableView,
    private readonly op: HashOp,
    longestChain: number
  ) {
    super();
    this.renderCode(chainSnippetFor(op.kind));
    this.setTargetBounds(chainTableBounds(longestChain));
  }

  /** Adds one timestamped step per entry in `steps`, and two for an `unlink`. */
  public playSteps(steps: readonly ChainStep[]): void {
    steps.forEach((step) => this.playStep(step));
  }

  private playStep(step: ChainStep): void {
    this.highlightCode(chainLineForStep(this.op.kind, step));
    switch (step.kind) {
      case 'computeHash':
        this.setRow(chainRow(step.index));
        this.focusOn(bucketCentre(step.index));
        this.lightBucket(step.index, canvasTheme.compare);
        break;
      case 'visit':
        this.visit(step.bucket, step.position);
        break;
      case 'alreadyPresent':
      case 'found':
        this.lightBucket(step.bucket, canvasTheme.accent);
        break;
      case 'notFound':
        this.lightBucket(step.bucket, canvasTheme.danger);
        this.resetPointers();
        break;
      case 'append':
        this.append(step.bucket, step.position, step.key);
        break;
      case 'unlink':
        this.unlink(step.bucket, step.position);
        return;
      default:
        step satisfies never;
    }
    this.finishSequence(true);
    if (endsOperation(step)) this.settle(step.bucket);
  }

  /** Ends the operation as the linked list does: the chain back in ink, `curr` and `prev` hidden. */
  private settle(bucket: number): void {
    this.resetPointers();
    this.view.chains[bucket].forEach((node) => this.resetColorNode(node));
    this.finishSequence(true);
  }

  private lightBucket(bucket: number, colour: string): void {
    highlightBoxedItem(this, this.view.buckets[bucket], colour, canvasTheme.onAccent);
  }

  private visit(bucket: number, position: number): void {
    if (position === 0) this.initialisePointer(CURRENT);
    else this.movePointerToNext(CURRENT);
    if (this.op.kind === 'delete' && position === 1) this.initialisePointer(PREV);
    else if (this.op.kind === 'delete' && position > 1) this.movePointerToNext(PREV);
    const node = this.view.chains[bucket][position];
    if (node.value === this.op.key) this.highlightRightNode(node);
    else this.highlightNotRightNode(node);
  }

  private append(bucket: number, position: number, key: number): void {
    const chain = this.view.chains[bucket];
    const node = newChainNode(key, bucket);
    this.createNodeAt(position, node, position + 1);
    if (position === 0) {
      this.initialiseHead(this.view.bucketArrows[bucket]);
    } else {
      chain[position - 1].next = node;
      this.linkLastToNew(chain[position - 1]);
    }
    chain.push(node);
    this.highlightRightNode(node);
    this.lightBucket(bucket, canvasTheme.accent);
  }

  private unlink(bucket: number, position: number): void {
    const chain = this.view.chains[bucket];
    const arrow = this.view.bucketArrows[bucket];
    const [node] = chain.splice(position, 1);
    const { next } = node;
    if (position === 0) {
      if (next) this.pointHeadToNext(arrow, next, bucketArrowStart(bucket));
      else this.setHeadToNull(arrow);
    } else {
      const prev: GraphicalLinkedListNode = chain[position - 1];
      prev.next = next;
      if (next) this.morphNextPointerToArc(prev);
      else this.setNextToNull(prev);
    }
    this.finishSequence(true);

    this.highlightCode(CHAIN_FREE_LINE);
    this.deleteNode(node);
    this.finishSequence(false);
    this.resetListAndColor(arrow, chain[0] ?? null);
    this.finishSequence(true);
  }
}
