import type { HeapOp, HeapOrder, HeapStep } from '@/Services/challenges/challenges';
import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import type GraphicalBSTNode from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalBSTNode';
import { type HeapScene, sceneGroups } from '../data-structure/heapScene';
import { stepFocus } from '../util/layout';
import { lineForStep, snippetFor } from '../util/stepLines';
import HeapAnimationProducer, { type HeapTone } from './HeapAnimationProducer';

type Tones = ReadonlyArray<readonly [index: number, tone: HeapTone]>;

/** The indices a step works on, or none when it works on the whole heap. */
const activeIndices = (step: HeapStep): number[] => {
  switch (step.kind) {
    case 'append':
    case 'settled':
    case 'reinserted':
      return [step.index];
    case 'compareParent':
      return [step.index, step.parent];
    case 'compareChildren':
      return step.right === null ? [step.index, step.left] : [step.index, step.left, step.right];
    case 'swap':
      return [step.parent, step.child];
    case 'takeRoot':
      return [0];
    default:
      return [];
  }
};

/** The colours a comparison lights: the key moving in accent, the key it is compared with in compare. */
const compareTones = (step: HeapStep): Tones => {
  if (step.kind === 'compareParent') {
    return [
      [step.index, 'accent'],
      [step.parent, 'compare'],
    ];
  }
  if (step.kind !== 'compareChildren') return [];
  const tones: [number, HeapTone][] = [
    [step.index, 'accent'],
    [step.best, 'compare'],
  ];
  if (step.right !== null) {
    tones.push([step.best === step.left ? step.right : step.left, 'pointer']);
  }
  return tones;
};

/**
 * Plays one operation's `HeapStep` log over a drawn heap, one timestamped sequence per step, with
 * only `HeapAnimationProducer`'s drawing methods.
 */
export default class HeapStepPlayer extends HeapAnimationProducer {
  private comparisons = 0;

  private swaps = 0;

  private lastCompareSwapped: boolean | null = null;

  private lit = new Map<GraphicalBSTNode, HeapTone>();

  private focus: DrawingBounds | null = null;

  public constructor(
    private readonly scene: HeapScene,
    order: HeapOrder,
    private readonly op: HeapOp
  ) {
    super();
    this.renderCode(snippetFor(op.kind, order));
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

  /** Adds one timestamped sequence per step in `steps`. */
  public playSteps(steps: readonly HeapStep[]): void {
    steps.forEach((step) => this.playStep(step));
  }

  private playStep(step: HeapStep): void {
    if (step.kind === 'append') this.lastCompareSwapped = null;
    this.highlightCode(lineForStep(this.op.kind, step, this.lastCompareSwapped));
    const before = this.currentSequence.length;
    this.drawStep(step);
    // A step with nothing to draw still holds, as sorting's highlightItem does, so its line can be read.
    if (this.currentSequence.length === before) {
      this.addSequenceAnimation(sceneGroups(this.scene).bars.animate());
    }
    this.focus = stepFocus(this.scene.nodes.length, activeIndices(step));
    this.finishSequence(true);
  }

  private drawStep(step: HeapStep): void {
    switch (step.kind) {
      case 'append':
        this.appendKey(this.scene, step.key);
        this.light([[step.index, 'accent']]);
        break;
      case 'compareParent':
      case 'compareChildren':
        this.comparisons += 1;
        this.lastCompareSwapped = step.swap;
        this.light(compareTones(step));
        break;
      case 'swap': {
        this.swaps += 1;
        this.swapKeys(this.scene, step.parent, step.child);
        const { nodes } = this.scene;
        this.light([
          [step.parent, this.lit.get(nodes[step.parent]) ?? 'accent'],
          [step.child, this.lit.get(nodes[step.child]) ?? 'compare'],
        ]);
        break;
      }
      case 'takeRoot':
        this.light([[0, 'danger']]);
        break;
      case 'moveLastToRoot':
        this.moveLastToRoot(this.scene);
        this.light([]);
        break;
      case 'poppedLast':
        this.removeOnlyKey(this.scene);
        this.light([]);
        break;
      case 'startRebuild':
        this.light([]);
        if (this.scene.nodes.length > 0) this.clearForRebuild(this.scene);
        break;
      default:
        this.light([]);
    }
  }

  /** Lights exactly `tones`, putting every other lit key still in the heap back to rest. */
  private light(tones: Tones): void {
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
