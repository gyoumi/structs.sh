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
import { FADE_MS, slotBounds, tableBounds } from '../util/layout';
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

/** Plays one operation's `HashStep` log over a drawn table, one timestamped step per entry. */
export default class HashTableAnimationProducer extends AnimationProducer {
  private probes = 0;

  private start = 0;

  private activeSlot: number | null = null;

  private activeColor: string | null = null;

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
    const index = stepSlotIndex(step);
    const color = stepHighlightColor(step);
    this.clearPreviousHighlight(index);
    const replaced = this.changeSlot(step);
    this.applyHighlight(index, color, replaced);
    if (step.kind === 'probe') this.lastProbed = step.slot;
    this.focusBox = index === null ? tableBounds() : slotBounds(index);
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

  private clearPreviousHighlight(nextIndex: number | null): void {
    if (this.activeSlot === null || this.activeSlot === nextIndex) return;
    const old = this.view.slots[this.activeSlot];
    this.hideImmediate(old.highlight);
    this.hideImmediate(old.pointer);
    this.addSequenceAnimation(
      old.indexLabel.animate(1).attr({ fill: canvasTheme.ink, 'font-weight': 400 })
    );
    this.addSequenceAnimation(
      old.value.animate(1).attr({
        fill: canvasTheme.ink,
        'fill-opacity': old.isTombstone ? TOMBSTONE_TEXT_OPACITY : 1,
      })
    );
  }

  private applyHighlight(index: number | null, color: string | null, replaced: boolean): void {
    if (
      index !== null &&
      color !== null &&
      (index !== this.activeSlot || color !== this.activeColor)
    ) {
      const target = this.view.slots[index];
      this.addSequenceAnimation(target.highlight.animate(1).attr({ fill: color, opacity: 1 }));
      this.addSequenceAnimation(target.pointer.animate(1).attr({ fill: color, opacity: 1 }));
      this.addSequenceAnimation(
        target.indexLabel.animate(1).attr({ fill: color, 'font-weight': 700 })
      );
      if (!replaced && index !== this.activeSlot) {
        this.addSequenceAnimation(
          target.value.animate(1).attr({ fill: canvasTheme.onAccent, 'fill-opacity': 1 })
        );
      }
    }
    this.activeSlot = index;
    this.activeColor = color;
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
