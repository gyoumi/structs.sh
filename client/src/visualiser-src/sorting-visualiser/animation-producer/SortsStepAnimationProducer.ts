import type { Polygon } from '@svgdotjs/svg.js';
import type { BarTone } from '../../../Services/compiler/arraySteps';
import type { StepTrace } from '../../common/AnimationProducer';
import { canvasTheme } from '../../common/canvasTheme';
import type { SortBar, SortPace, SortPointer, SortStep } from '../c/sortStep';
import GraphicalSortsElement from '../data-structure/GraphicalSortsElement';
import { getBarHeight } from '../util/helpers';
import SortsAnimationProducer from './SortsAnimationProducer';
import { holdRunner, recolourRunners, slideToRowRunners } from './sortsRunners';

const MERGE_ROW_GAP = 42;

/** How long each pace's steps last whatever moves in them, and how long a bar takes to change colour. */
const PACES: Record<SortPace, { lasts: number; colours: number }> = {
  beat: { lasts: 400, colours: 1 },
  easedBeat: { lasts: 400, colours: 10 },
  pointers: { lasts: 300, colours: 1 },
  comparison: { lasts: 150, colours: 150 },
  instant: { lasts: 1, colours: 1 },
};

const colourOf = (tone: BarTone): string => {
  switch (tone) {
    case 'plain':
      return canvasTheme.ink;
    case 'accent':
      return canvasTheme.accent;
    case 'compare':
      return canvasTheme.compare;
    case 'pointer':
      return canvasTheme.pointer;
    case 'danger':
      return canvasTheme.danger;
    default:
      return tone satisfies never;
  }
};

/** Plays a sort's steps on the drawn bars with the sorting page's own motions. */
export default class SortsStepAnimationProducer extends SortsAnimationProducer {
  /** The bars as drawn, in slot order. */
  private readonly elements: GraphicalSortsElement[];

  /** How far the row merge sort merges into is below the other. */
  private readonly drop: number;

  private polygons: Record<SortPointer['name'], Polygon> | null = null;

  private shownPointers: readonly SortPointer[] = [];

  private counts: Record<string, number> = {};

  private trace: StepTrace | null = null;

  /** `elements` is in the sorted order once `play` returns. */
  public constructor(elements: GraphicalSortsElement[]) {
    super();
    this.elements = elements;
    const tallest = Math.max(0, ...elements.map(({ data }) => getBarHeight(data.value)));
    this.drop = Math.ceil(tallest + MERGE_ROW_GAP);
  }

  protected get counter(): number | undefined {
    return this.counts.comparisons;
  }

  protected get stepCounters(): Record<string, number> {
    const { comparisons, ...named } = this.counts;
    return named;
  }

  protected get stepTrace(): StepTrace | null {
    return this.trace;
  }

  /** Adds a sort's steps to the timeline. */
  public play(steps: SortStep[]): void {
    // A step's bar has the id of the slot it started in.
    const drawn = [...this.elements];
    const shown = drawn.map(
      ({ data }, slot): SortBar => ({
        id: slot,
        value: data.value,
        slot,
        row: 'top',
        tone: 'plain',
        label: 'plain',
        faded: false,
      })
    );
    steps.forEach((step) => {
      this.playStep(step, drawn, shown);
      step.bars.forEach((bar) => {
        shown[bar.id] = bar;
      });
    });
    shown.forEach(({ slot }, id) => {
      this.elements[slot] = drawn[id];
    });
  }

  private playStep(
    step: SortStep,
    drawn: readonly GraphicalSortsElement[],
    shown: readonly SortBar[]
  ): void {
    const { lasts, colours } = PACES[step.pace];
    step.bars
      .filter(({ id, tone, label }) => tone !== shown[id].tone || label !== shown[id].label)
      .flatMap(({ id, tone, label }) => {
        const colour = colourOf(tone);
        return recolourRunners(drawn[id], colour, colourOf(label), colour, colours);
      })
      .forEach((runner) => this.addSequenceAnimation(runner));
    step.bars.forEach(({ id, slot, row, faded }) => {
      const before = shown[id];
      if (slot !== before.slot || row !== before.row) {
        slideToRowRunners(drawn[id], slot, row === 'below' ? this.drop : 0).forEach((runner) =>
          this.addSequenceAnimation(runner)
        );
      }
      if (faded !== before.faded) this.fadeItem(drawn[id], faded);
    });
    this.playPointers(step);
    if (!this.highlightedLines.includes(step.line)) this.highlightCode(step.line);
    this.addSequenceAnimation(holdRunner(this.codeTargets[step.line - 1].rectTarget, lasts));
    this.counts = step.counts;
    this.trace = step.trace;
    this.finishSequence(step.pauses);
  }

  /** Shows the pointers that are new or changed where the step has them, and hides those it doesn't have. */
  private playPointers({ pointers }: SortStep): void {
    const before = this.shownPointers;
    this.shownPointers = pointers;
    if (pointers.length === 0) {
      before.forEach(({ name }) =>
        this.addSequenceAnimation(this.polygonOf(name).animate(300).attr({ opacity: 0 }))
      );
      return;
    }
    pointers.forEach(({ name, slot, tone }) => {
      const drawn = before.find((pointer) => pointer.name === name);
      if (drawn?.slot === slot && drawn.tone === tone) return;
      this.initialisePointer(this.polygonOf(name), slot, colourOf(tone));
    });
  }

  /** The pointer as drawn. The first time, both are drawn, hidden and under the first bar. */
  private polygonOf(name: SortPointer['name']): Polygon {
    this.polygons ??= {
      i: GraphicalSortsElement.pointer(0, canvasTheme.pointer),
      j: GraphicalSortsElement.pointer(0, canvasTheme.danger),
    };
    return this.polygons[name];
  }
}
