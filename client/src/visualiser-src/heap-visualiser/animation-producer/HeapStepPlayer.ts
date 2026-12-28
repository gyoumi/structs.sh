import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import type GraphicalBSTNode from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalBSTNode';
import { holdRunner } from '@/visualiser-src/sorting-visualiser/animation-producer/sortsRunners';
import { type HeapScene, sceneGroups } from '../data-structure/heapScene';
import type { HeapStep } from '../c/heapStep';
import { stepFocus } from '../util/layout';
import HeapAnimationProducer, { type HeapTone } from './HeapAnimationProducer';

type Tones = ReadonlyArray<readonly [index: number, tone: HeapTone]>;

const activeIndices = (step: HeapStep): number[] => {
  switch (step.kind) {
    case 'append':
    case 'settled':
    case 'reinserted':
      return [step.index];
    case 'compareParent':
      return [step.index, step.parent];
    case 'compareChildren':
      return [step.index, step.left, step.right];
    case 'compareChild':
      return [step.index, step.child];
    case 'swap':
      return [step.parent, step.child];
    case 'takeRoot':
      return [0];
    case 'moveLastToRoot':
    case 'poppedLast':
    case 'startRebuild':
    case 'empty':
    case 'heapFull':
      return [];
    default:
      return step satisfies never;
  }
};

type HeapComparison = Extract<
  HeapStep,
  { kind: 'compareParent' | 'compareChildren' | 'compareChild' }
>;

/** The key being moved in `accent`, and the one it may swap with in `compare`. A child that lost to the other is in `pointer`. */
const compareTones = (step: HeapComparison): Tones => {
  switch (step.kind) {
    case 'compareParent':
      return [
        [step.index, 'accent'],
        [step.parent, 'compare'],
      ];
    case 'compareChildren':
      return [
        [step.index, 'accent'],
        [step.best, 'compare'],
        [step.best === step.left ? step.right : step.left, 'pointer'],
      ];
    case 'compareChild':
      return [
        [step.index, 'accent'],
        [step.child, 'compare'],
      ];
    default:
      return step satisfies never;
  }
};

/**
 * Plays one operation's steps over a drawn heap, one timestamped sequence per step, with only
 * `HeapAnimationProducer`'s drawing methods.
 */
export default class HeapStepPlayer extends HeapAnimationProducer {
  private comparisons = 0;

  private swaps = 0;

  private lit = new Map<GraphicalBSTNode, HeapTone>();

  private focus: DrawingBounds | null = null;

  public constructor(private readonly scene: HeapScene) {
    super();
  }

  protected get counter(): number {
    return this.comparisons;
  }

  protected get stepCounters(): Record<string, number> {
    return { comparisons: this.comparisons, swaps: this.swaps };
  }

  protected get stepFocus(): DrawingBounds | null {
    return this.focus;
  }

  public playSteps(steps: readonly HeapStep[]): void {
    steps.forEach((step) => this.playStep(step));
  }

  private playStep(step: HeapStep): void {
    this.highlightCode(step.line);
    const before = this.currentSequence.length;
    this.drawStep(step);
    if (this.currentSequence.length === before) {
      this.addSequenceAnimation(holdRunner(sceneGroups(this.scene).bars));
    }
    this.focus = stepFocus(this.scene.nodes.length, activeIndices(step));
    this.finishSequence(true);
  }

  private drawStep(step: HeapStep): void {
    switch (step.kind) {
      case 'append':
        this.appendKey(this.scene, step.key);
        this.lightOnly([[step.index, 'accent']]);
        break;
      case 'compareParent':
      case 'compareChildren':
      case 'compareChild':
        this.comparisons += 1;
        this.lightOnly(compareTones(step));
        break;
      case 'swap': {
        this.swaps += 1;
        this.swapKeys(this.scene, step.parent, step.child);
        const { nodes } = this.scene;
        this.lightOnly([
          [step.parent, this.lit.get(nodes[step.parent]) ?? 'accent'],
          [step.child, this.lit.get(nodes[step.child]) ?? 'compare'],
        ]);
        break;
      }
      case 'takeRoot':
        this.lightOnly([[0, 'danger']]);
        break;
      case 'moveLastToRoot':
        this.replaceRootWithLast(this.scene);
        this.lightOnly([]);
        break;
      case 'poppedLast':
        this.removeOnlyKey(this.scene);
        this.lightOnly([]);
        break;
      case 'startRebuild':
        this.lightOnly([]);
        if (this.scene.nodes.length > 0) this.clearScene(this.scene);
        break;
      case 'settled':
      case 'reinserted':
      case 'empty':
      case 'heapFull':
        this.lightOnly([]);
        break;
      default:
        step satisfies never;
    }
  }

  private lightOnly(tones: Tones): void {
    const { nodes } = this.scene;
    const next = new Map(tones.map(([index, tone]) => [nodes[index], tone] as const));
    this.lit.forEach((_, node) => {
      const index = nodes.indexOf(node);
      if (!next.has(node) && index !== -1) this.highlightKey(this.scene, index, null);
    });
    next.forEach((tone, node) => {
      if (this.lit.get(node) !== tone) this.highlightKey(this.scene, nodes.indexOf(node), tone);
    });
    this.lit = next;
  }
}
