import { getX, getCx } from '@/visualiser-src/sorting-visualiser/util/helpers';
import GraphicalSortsElement from '@/visualiser-src/sorting-visualiser/data-structure/GraphicalSortsElement';
import SortsAnimationProducer from '@/visualiser-src/sorting-visualiser/animation-producer/SortsAnimationProducer';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import { bubbleCodeSnippet } from './codeSnippets';

export default class SortsBubbleAnimationProducer extends SortsAnimationProducer {
  private passCount = 0;

  private swapCount = 0;

  /** Outer passes that made at least one comparison so far. */
  public get passes(): number {
    return this.passCount;
  }

  /** Swaps made so far. */
  public get swaps(): number {
    return this.swapCount;
  }

  protected get stepCounters(): Record<string, number> {
    return { passes: this.passCount, swaps: this.swapCount };
  }

  public startPass(): void {
    this.passCount += 1;
  }

  public countSwap(): void {
    this.swapCount += 1;
  }

  public renderBubbleCode() {
    this.renderCode(bubbleCodeSnippet);
  }

  public bubbleSwap(
    from: GraphicalSortsElement,
    fromIndex: number,
    to: GraphicalSortsElement,
    isLast: boolean
  ) {
    const xFrom = getX(fromIndex);
    const cxFrom = getCx(fromIndex);
    const xTo = getX(fromIndex + 1);
    const cxTo = getCx(fromIndex + 1);

    this.addSequenceAnimation(from.boxTarget.animate().x(xTo));
    this.addSequenceAnimation(from.numberTarget.animate().cx(cxTo));
    this.addSequenceAnimation(to.boxTarget.animate().x(xFrom));
    this.addSequenceAnimation(to.numberTarget.animate().cx(cxFrom));
    this.finishSequence();
    this.addSequenceAnimation(
      to.boxTarget.animate(1).attr({ stroke: canvasTheme.ink, fill: canvasTheme.ink })
    );
    this.addSequenceAnimation(to.numberTarget.animate(1).attr({ fill: canvasTheme.ink }));
    if (isLast) {
      this.addSequenceAnimation(
        from.boxTarget.animate(1).attr({ stroke: canvasTheme.ink, fill: canvasTheme.ink })
      );
      this.addSequenceAnimation(from.boxTarget.animate(1).attr({ fill: canvasTheme.ink }));
      this.addSequenceAnimation(from.numberTarget.animate(1).attr({ fill: canvasTheme.ink }));
    }
  }

  public compare(item1: GraphicalSortsElement, item2: GraphicalSortsElement, isLast: boolean) {
    this.addSequenceAnimation(item1.boxTarget.animate(10).attr({ stroke: canvasTheme.accent }));
    this.addSequenceAnimation(item2.boxTarget.animate(10).attr({ stroke: canvasTheme.accent }));
    this.addSequenceAnimation(item1.boxTarget.animate(10).attr({ fill: canvasTheme.accent }));
    this.addSequenceAnimation(item2.boxTarget.animate(10).attr({ fill: canvasTheme.accent }));
    this.addSequenceAnimation(item1.numberTarget.animate(10).attr({ fill: canvasTheme.accent }));
    this.addSequenceAnimation(item2.numberTarget.animate(10).attr({ fill: canvasTheme.accent }));
    this.addSequenceAnimation(item1.numberTarget.animate().attr({ opacity: 1 }));
    this.finishSequence();
    if (item1.data.value <= item2.data.value) {
      this.addSequenceAnimation(item1.boxTarget.animate(1).attr({ stroke: canvasTheme.ink }));
      this.addSequenceAnimation(item1.boxTarget.animate(1).attr({ fill: canvasTheme.ink }));
      this.addSequenceAnimation(item1.numberTarget.animate(1).attr({ fill: canvasTheme.ink }));
    }
    if (isLast) {
      this.addSequenceAnimation(item2.boxTarget.animate(1).attr({ stroke: canvasTheme.ink }));
      this.addSequenceAnimation(item2.boxTarget.animate(1).attr({ fill: canvasTheme.ink }));
      this.addSequenceAnimation(item2.numberTarget.animate(1).attr({ fill: canvasTheme.ink }));
    }
  }
}
