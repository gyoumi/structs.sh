import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import LinkedListDeleteAnimationProducer from '@/visualiser-src/linked-list-visualiser/animation-producer/LinkedListDeleteAnimationProducer';
import { CURRENT, PREV } from '@/visualiser-src/linked-list-visualiser/util/constants';
import { highlightItemRunners } from '@/visualiser-src/sorting-visualiser/animation-producer/sortsRunners';
import type { ChainedTableStep, ChainOperation } from '../c/chainingProgram';
import { type ChainedTableView, newChainNode } from '../data-structure/ChainedTableCanvas';
import { bucketArrowStart, bucketCentre, chainedTableBounds, chainRow } from '../util/chainLayout';

type Operation = { operation: ChainOperation; key: number };

type LitBucket = { status: 'none' } | { status: 'lit'; bucket: number };

/** Plays one operation's steps over a drawn table, its chains with the linked list page's motions. */
export default class ChainingAnimationProducer extends LinkedListDeleteAnimationProducer {
  private lit: LitBucket = { status: 'none' };

  public constructor(
    private readonly view: ChainedTableView,
    private running: Operation,
    maxChainLength: number
  ) {
    super();
    this.setTargetBounds(chainedTableBounds(maxChainLength));
  }

  /**
   * Adds one timestamped step per entry in `steps`, and one that turns the chain plain at the end.
   * They are the steps of `running`, by default the producer's own operation.
   */
  public playSteps(steps: readonly ChainedTableStep[], running: Operation = this.running): void {
    this.running = running;
    steps.forEach((step) => this.playStep(step));
  }

  /** Puts the bucket the last operation lit back at rest, as a step if `timestamped`. */
  public rest(timestamped: boolean): void {
    if (this.lit.status === 'lit') {
      this.colourBucket(this.lit.bucket, canvasTheme.nodeFill, canvasTheme.ink, canvasTheme.ink);
    }
    this.lit = { status: 'none' };
    this.finishSequence(timestamped);
  }

  private playStep(step: ChainedTableStep): void {
    this.highlightCode(step.line);
    switch (step.kind) {
      case 'computeHash':
        this.setRow(chainRow(step.index));
        this.focusOn(bucketCentre(step.index));
        this.highlightBucket(step.index, canvasTheme.compare);
        this.finishSequence(true);
        break;
      case 'visit':
        this.visit(step.bucket, step.position);
        this.finishSequence(true);
        break;
      case 'alreadyPresent':
      case 'found':
        this.highlightBucket(step.bucket, canvasTheme.accent);
        this.finishAndSettle(step.bucket);
        break;
      case 'notFound':
        this.highlightBucket(step.bucket, canvasTheme.danger);
        this.resetPointers();
        this.finishAndSettle(step.bucket);
        break;
      case 'append':
        this.append(step.bucket, step.position, step.key);
        this.finishAndSettle(step.bucket);
        break;
      case 'unlink':
        this.unlink(step.bucket, step.position);
        this.finishSequence(true);
        break;
      case 'free':
        this.free(step.bucket, step.position);
        this.finishSequence(true);
        break;
      default:
        step satisfies never;
    }
  }

  private finishAndSettle(bucket: number): void {
    this.finishSequence(true);
    this.resetPointers();
    this.view.chains[bucket].forEach((node) => this.resetColorNode(node));
    this.finishSequence(true);
  }

  private highlightBucket(bucket: number, colour: string): void {
    this.colourBucket(bucket, colour, canvasTheme.onAccent);
    this.lit = { status: 'lit', bucket };
  }

  private colourBucket(bucket: number, ...colours: [fill: string, text: string, ink?: string]) {
    highlightItemRunners(this.view.buckets[bucket], ...colours).forEach((runner) =>
      this.addSequenceAnimation(runner)
    );
  }

  private visit(bucket: number, position: number): void {
    if (position === 0) this.initialisePointer(CURRENT);
    else this.movePointerToNext(CURRENT);
    const { operation, key } = this.running;
    if (operation === 'delete' && position === 1) this.initialisePointer(PREV);
    else if (operation === 'delete' && position > 1) this.movePointerToNext(PREV);
    const node = this.view.chains[bucket][position];
    if (node.value === key) this.highlightRightNode(node);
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

  /** Takes the arrow to the node past it, or away when nothing comes after. */
  private unlink(bucket: number, position: number): void {
    const chain = this.view.chains[bucket];
    const { next } = chain[position];
    if (position === 0) {
      const arrow = this.view.bucketArrows[bucket];
      if (next) this.pointHeadToNext(arrow, next, bucketArrowStart(bucket));
      else this.setHeadToNull(arrow);
      return;
    }
    const prev = chain[position - 1];
    prev.next = next;
    if (next) this.morphNextPointerToArc(prev);
    else this.setNextToNull(prev);
  }

  /** Fades the node out, then closes the gap. */
  private free(bucket: number, position: number): void {
    const chain = this.view.chains[bucket];
    const [node] = chain.splice(position, 1);
    this.deleteNode(node);
    this.finishSequence(false);
    this.resetListAndColor(this.view.bucketArrows[bucket], chain[0] ?? null);
  }
}
