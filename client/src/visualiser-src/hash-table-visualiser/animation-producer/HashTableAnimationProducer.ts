import { Runner, type Element } from '@svgdotjs/svg.js';
import type { HashOp, HashSlot, HashStep } from '@/Services/challenges/challenges';
import AnimationProducer, { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import {
  HashTableView,
  TOMBSTONE_TEXT_OPACITY,
  addValueText,
} from '../data-structure/HashTableCanvas';
import { isWrapProbe, stepBanner } from '../util/bannerText';
import { FADE_MS, SLIDE_MS, pointerPoints, slotBounds, tableBounds } from '../util/layout';
import { lineForStep, snippetFor } from '../util/stepLines';

const stepSlotIndex = (step: HashStep): number | null => {
  if (step.kind === 'computeHash' || step.kind === 'notFound' || step.kind === 'tableFull') {
    return null;
  }
  return step.index;
};

const stepHighlightColor = (step: HashStep): string | null => {
  if (step.kind === 'probe') return canvasTheme.compare;
  if (step.kind === 'place' || step.kind === 'found' || step.kind === 'alreadyPresent') {
    return canvasTheme.accent;
  }
  if (step.kind === 'markTombstone') return canvasTheme.danger;
  return null;
};

const stepTargetIndex = (step: HashStep): number | null =>
  step.kind === 'probe' && step.firstTombstone !== null && step.firstTombstone !== step.index
    ? step.firstTombstone
    : null;

/** Plays one operation's `HashStep` log over a drawn table, one timestamped step per entry. */
export default class HashTableAnimationProducer extends AnimationProducer {
  private probes = 0;

  private start = 0;

  private activeSlot: number | null = null;

  private activeColor: string | null = null;

  private targetSlot: number | null = null;

  private wrapShown = false;

  private lastProbed: HashSlot | null = null;

  private focusBox: DrawingBounds = tableBounds();

  private currentStatus: string | null = null;

  public constructor(
    private readonly view: HashTableView,
    private readonly op: HashOp
  ) {
    super();
    this.renderCode(snippetFor(op.kind));
  }

  protected get counter(): number {
    return this.probes;
  }

  protected get stepBounds(): DrawingBounds {
    return tableBounds();
  }

  protected get stepFocus(): DrawingBounds | null {
    return this.focusBox;
  }

  protected get stepStatus(): string | null {
    return this.currentStatus;
  }

  /** Adds one timestamped sequence per step in `steps`. */
  public playSteps(steps: readonly HashStep[]): void {
    steps.forEach((step) => this.playStep(step));
  }

  private playStep(step: HashStep): void {
    if (step.kind === 'computeHash') this.start = step.index;
    if (step.kind === 'probe') this.probes = step.probeNumber;
    this.currentStatus = stepBanner(this.op.key, this.start, this.probes, step);
    this.highlightCode(lineForStep(this.op.kind, step, this.lastProbed));
    this.addSequenceAnimation(new Runner(FADE_MS));
    this.showWrap(isWrapProbe(step));
    const nextActive = stepSlotIndex(step);
    const nextColor = stepHighlightColor(step);
    const nextTarget = stepTargetIndex(step);
    const replaced = this.changeSlot(step);
    this.updateSlots(nextActive, nextColor, nextTarget, replaced);
    this.movePointer(nextActive, nextColor);
    this.activeSlot = nextActive;
    this.activeColor = nextColor;
    this.targetSlot = nextTarget;
    if (step.kind === 'probe') this.lastProbed = step.slot;
    this.focusBox = nextActive === null ? tableBounds() : slotBounds(nextActive);
    this.finishSequence(true);
  }

  private fade(element: Element, opacity: number): void {
    this.addSequenceAnimation(element.animate(FADE_MS).attr({ opacity }));
  }

  private hideImmediate(element: Element): void {
    this.addSequenceAnimation(element.animate(1).attr({ opacity: 0 }));
  }

  private showWrap(shown: boolean): void {
    if (shown === this.wrapShown) return;
    this.fade(this.view.wrap, shown ? 1 : 0);
    this.wrapShown = shown;
  }

  private updateSlots(
    nextActive: number | null,
    nextColor: string | null,
    nextTarget: number | null,
    replaced: boolean
  ): void {
    const affected = new Set(
      [this.activeSlot, this.targetSlot, nextActive, nextTarget].filter(
        (i): i is number => i !== null
      )
    );
    affected.forEach((i) => this.syncSlotRole(i, nextActive, nextColor, nextTarget, replaced));
  }

  private syncSlotRole(
    i: number,
    nextActive: number | null,
    nextColor: string | null,
    nextTarget: number | null,
    replaced: boolean
  ): void {
    const slot = this.view.slots[i];
    if (i === nextActive && nextColor !== null) {
      if (i === this.targetSlot) this.hideImmediate(slot.targetHighlight);
      if (i !== this.activeSlot || nextColor !== this.activeColor) {
        this.addSequenceAnimation(slot.highlight.animate(1).attr({ fill: nextColor, opacity: 1 }));
        this.addSequenceAnimation(
          slot.indexLabel.animate(1).attr({ fill: nextColor, 'font-weight': 700 })
        );
      }
      if (!(replaced && i === nextActive) && i !== this.activeSlot && i !== this.targetSlot) {
        this.addSequenceAnimation(
          slot.value.animate(1).attr({ fill: canvasTheme.onAccent, 'fill-opacity': 1 })
        );
      }
      return;
    }

    if (i === nextTarget) {
      if (i === this.activeSlot) this.hideImmediate(slot.highlight);
      if (i !== this.targetSlot) {
        this.addSequenceAnimation(slot.targetHighlight.animate(1).attr({ opacity: 1 }));
        this.addSequenceAnimation(
          slot.indexLabel.animate(1).attr({ fill: canvasTheme.pointer, 'font-weight': 700 })
        );
        if (i !== this.activeSlot) {
          this.addSequenceAnimation(
            slot.value.animate(1).attr({ fill: canvasTheme.onAccent, 'fill-opacity': 1 })
          );
        }
      }
      return;
    }

    if (i === this.activeSlot) this.hideImmediate(slot.highlight);
    if (i === this.targetSlot) this.hideImmediate(slot.targetHighlight);
    this.addSequenceAnimation(
      slot.indexLabel.animate(1).attr({ fill: canvasTheme.ink, 'font-weight': 400 })
    );
    this.addSequenceAnimation(
      slot.value.animate(1).attr({
        fill: canvasTheme.ink,
        'fill-opacity': slot.isTombstone ? TOMBSTONE_TEXT_OPACITY : 1,
      })
    );
  }

  private movePointer(nextActive: number | null, nextColor: string | null): void {
    const { pointer } = this.view;
    if (nextActive === null || nextColor === null) {
      if (this.activeSlot !== null) this.hideImmediate(pointer);
      return;
    }
    if (this.activeSlot === null) {
      this.addSequenceAnimation(pointer.animate(1).plot(pointerPoints(nextActive)));
      this.addSequenceAnimation(pointer.animate(1).attr({ fill: nextColor, opacity: 1 }));
      return;
    }
    if (nextActive === this.activeSlot) {
      if (nextColor !== this.activeColor) {
        this.addSequenceAnimation(pointer.animate(1).attr({ fill: nextColor }));
      }
      return;
    }
    if (nextActive === this.activeSlot + 1) {
      this.addSequenceAnimation(pointer.animate(SLIDE_MS).plot(pointerPoints(nextActive)));
      if (nextColor !== this.activeColor) {
        this.addSequenceAnimation(pointer.animate(1).attr({ fill: nextColor }));
      }
      return;
    }
    this.addSequenceAnimation(pointer.animate(1).plot(pointerPoints(nextActive)));
    this.addSequenceAnimation(pointer.animate(1).attr({ fill: nextColor, opacity: 1 }));
  }

  private replaceValue(index: number, slot: HashSlot): void {
    const view = this.view.slots[index];
    view.isTombstone = slot.kind === 'tombstone';
    const next = addValueText(view.group, index, slot, true);
    this.hideImmediate(view.value);
    this.fade(next, 1);
    view.value = next;
  }

  private changeSlot(step: HashStep): boolean {
    if (step.kind === 'place') {
      this.replaceValue(step.index, { kind: 'occupied', key: step.key });
      if (step.replacedTombstone) this.setTombstoneBorder(step.index, false);
      return true;
    }
    if (step.kind === 'markTombstone') {
      this.replaceValue(step.index, { kind: 'tombstone' });
      this.setTombstoneBorder(step.index, true);
      return true;
    }
    return false;
  }

  private setTombstoneBorder(index: number, tombstone: boolean): void {
    const view = this.view.slots[index];
    this.fade(view.dashedBorder, tombstone ? 1 : 0);
    this.fade(view.solidBorder, tombstone ? 0 : 1);
  }
}
