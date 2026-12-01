import type { ChainStep, HashOp } from '@/Services/challenges/challenges';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import LinkedListDeleteAnimationProducer from '@/visualiser-src/linked-list-visualiser/animation-producer/LinkedListDeleteAnimationProducer';
import type GraphicalLinkedListNode from '@/visualiser-src/linked-list-visualiser/data-structure/GraphicalLinkedListNode';
import { CURRENT, PREV } from '@/visualiser-src/linked-list-visualiser/util/constants';
import { highlightBoxedItem } from '@/visualiser-src/sorting-visualiser/animation-producer/SortsAnimationProducer';
import { ChainedTableView, newChainNode } from '../data-structure/ChainedTableCanvas';
import { chainLineForStep, chainSnippetFor, chainUnlinkLines } from '../util/chainCode';
import { bucketArrowStart, bucketCentre, chainedTableBounds, chainRow } from '../util/chainLayout';

type SettlingStep = Extract<
  ChainStep,
  { kind: 'found' | 'alreadyPresent' | 'append' | 'notFound' }
>;

const needsSettle = (step: Exclude<ChainStep, { kind: 'unlink' }>): step is SettlingStep =>
  step.kind === 'found' ||
  step.kind === 'alreadyPresent' ||
  step.kind === 'append' ||
  step.kind === 'notFound';

export default class ChainingAnimationProducer extends LinkedListDeleteAnimationProducer {
  public constructor(
    private readonly view: ChainedTableView,
    private readonly op: HashOp,
    maxChainLength: number
  ) {
    super();
    this.renderCode(chainSnippetFor(op.kind));
    this.setTargetBounds(chainedTableBounds(maxChainLength));
  }

  public playSteps(steps: readonly ChainStep[]): void {
    steps.forEach((step) => this.playStep(step));
  }

  private playStep(step: ChainStep): void {
    if (step.kind === 'unlink') {
      this.unlink(step.bucket, step.position);
      return;
    }
    this.highlightCode(chainLineForStep(this.op.kind, step));
    switch (step.kind) {
      case 'computeHash':
        this.setRow(chainRow(step.index));
        this.focusOn(bucketCentre(step.index));
        this.highlightBucket(step.index, canvasTheme.compare);
        break;
      case 'visit':
        this.visit(step.bucket, step.position);
        break;
      case 'alreadyPresent':
      case 'found':
        this.highlightBucket(step.bucket, canvasTheme.accent);
        break;
      case 'notFound':
        this.highlightBucket(step.bucket, canvasTheme.danger);
        this.resetPointers();
        break;
      case 'append':
        this.append(step.bucket, step.position, step.key);
        break;
      default:
        step satisfies never;
    }
    this.finishSequence(true);
    if (needsSettle(step)) this.settle(step.bucket);
  }

  private settle(bucket: number): void {
    this.resetPointers();
    this.view.chains[bucket].forEach((node) => this.resetColorNode(node));
    this.finishSequence(true);
  }

  private highlightBucket(bucket: number, colour: string): void {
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
    this.highlightBucket(bucket, canvasTheme.accent);
  }

  private unlink(bucket: number, position: number): void {
    const { relink, free } = chainUnlinkLines(position);
    this.highlightCode(relink);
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

    this.highlightCode(free);
    this.deleteNode(node);
    this.finishSequence(false);
    this.resetListAndColor(arrow, chain[0] ?? null);
    this.finishSequence(true);
  }
}
