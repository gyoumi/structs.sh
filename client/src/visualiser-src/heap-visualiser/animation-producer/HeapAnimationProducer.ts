import type { Runner } from '@svgdotjs/svg.js';
import type { HeapOp, HeapOrder, HeapStep } from '@/Services/challenges/challenges';
import AnimationProducer, { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import {
  type HeapHighlightTone,
  type HeapItemView,
  type HeapScene,
  highlightIndex,
  swapIndices,
} from '../data-structure/HeapCanvas';
import {
  appendToHeap,
  clearForRebuild,
  moveLastToRoot,
  paceStep,
  removeOnlyKey,
} from '../data-structure/heapCanvasOps';
import { moveLastBounds, stepBounds, stepFocus } from '../util/layout';
import { lineForStep, snippetFor } from '../util/stepLines';

type Tones = ReadonlyArray<readonly [index: number, tone: HeapHighlightTone]>;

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
  const tones: [number, HeapHighlightTone][] = [
    [step.index, 'accent'],
    [step.best, 'compare'],
  ];
  if (step.right !== null)
    tones.push([step.best === step.left ? step.right : step.left, 'pointer']);
  return tones;
};

/** Plays one operation's `HeapStep` log over a drawn heap, one timestamped step per entry. */
export default class HeapAnimationProducer extends AnimationProducer {
  private comparisons = 0;

  private swaps = 0;

  private lastCompareSwapped: boolean | null = null;

  private lit = new Map<HeapItemView, HeapHighlightTone>();

  private bounds: DrawingBounds | null = null;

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

  protected get stepBounds(): DrawingBounds | null {
    return this.bounds;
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
    this.animate(step);
    const count = this.scene.slotCount;
    if (step.kind === 'moveLastToRoot') {
      this.bounds = moveLastBounds(step.from);
      this.focus = this.bounds;
    } else {
      this.bounds = stepBounds(count);
      this.focus = stepFocus(count, activeIndices(step));
    }
    this.finishSequence(true);
  }

  private animate(step: HeapStep): void {
    switch (step.kind) {
      case 'append':
        this.add(appendToHeap(this.scene, step.key));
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
        this.add(swapIndices(this.scene, step.parent, step.child));
        const { items } = this.scene;
        this.light([
          [step.parent, this.lit.get(items[step.parent]) ?? 'accent'],
          [step.child, this.lit.get(items[step.child]) ?? 'compare'],
        ]);
        break;
      }
      case 'takeRoot':
        this.light([[0, 'danger']]);
        break;
      case 'moveLastToRoot':
        this.add(moveLastToRoot(this.scene, step.from));
        this.light([]);
        break;
      case 'poppedLast':
        this.add(removeOnlyKey(this.scene));
        this.light([]);
        break;
      case 'startRebuild':
        this.light([]);
        this.add(clearForRebuild(this.scene));
        break;
      case 'settled':
      case 'reinserted':
        if (!this.light([])) this.add([paceStep(this.scene)]);
        break;
      default:
        this.light([]);
        this.add([paceStep(this.scene)]);
    }
  }

  private add(runners: readonly Runner[]): void {
    runners.forEach((runner) => this.addSequenceAnimation(runner));
  }

  /**
   * Lights exactly `tones`, putting every other lit key still in the heap back to rest first.
   * Returns whether any colour changed.
   */
  private light(tones: Tones): boolean {
    const { items } = this.scene;
    const next = new Map(tones.map(([index, tone]) => [items[index], tone] as const));
    const changes: [HeapItemView, HeapHighlightTone | null][] = [];
    this.lit.forEach((_, item) => {
      if (!next.has(item) && items.includes(item)) changes.push([item, null]);
    });
    next.forEach((tone, item) => {
      if (this.lit.get(item) !== tone) changes.push([item, tone]);
    });
    changes.forEach(([item, tone]) => {
      this.add(highlightIndex(this.scene, items.indexOf(item), tone));
    });
    this.lit = next;
    return changes.length > 0;
  }
}
