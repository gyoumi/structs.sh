import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import SortsAnimationProducer from '@/visualiser-src/sorting-visualiser/animation-producer/SortsAnimationProducer';
import type { HashSlot, HashStep, HashTableStep } from '../c/hashTableStep';
import { HashTableView, keyLook, keyOpacity } from '../data-structure/HashTableCanvas';
import { bucketBounds, tableBounds } from '../util/layout';
import {
  INITIAL_VISUAL_STATE,
  advanceVisualState,
  type HighlightRole,
  type PointerTransition,
  type SlotVisualRole,
  type TableVisualState,
  type WrapTransition,
} from '../util/visualState';

const colorForRole = (role: HighlightRole): string => {
  switch (role) {
    case 'probe':
      return canvasTheme.compare;
    case 'success':
      return canvasTheme.accent;
    case 'danger':
      return canvasTheme.danger;
    default:
      return role satisfies never;
  }
};

const sameRole = (a: SlotVisualRole, b: SlotVisualRole): boolean =>
  a.kind === b.kind && (a.kind !== 'active' || b.kind !== 'active' || a.role === b.role);

/** The slot a step leaves behind, when it changes one. */
const changedSlot = (step: HashStep): { index: number; slot: HashSlot } | null => {
  switch (step.kind) {
    case 'place':
      return { index: step.index, slot: { kind: 'occupied', key: step.key } };
    case 'markTombstone':
      return { index: step.index, slot: { kind: 'tombstone' } };
    default:
      return null;
  }
};

/**
 * Plays one operation's steps over a drawn table with sorting's highlights and pointer.
 * Each step moves the pointer, changes a key and fades the wrap arc first, then highlights the
 * buckets and holds.
 */
export default class HashTableAnimationProducer extends SortsAnimationProducer {
  private visual: TableVisualState = INITIAL_VISUAL_STATE;

  private focusBox: DrawingBounds = tableBounds();

  private readonly slots: HashSlot[];

  public constructor(
    private readonly view: HashTableView,
    slots: readonly HashSlot[]
  ) {
    super();
    this.slots = slots.map((slot) => ({ ...slot }));
  }

  protected get counter(): number {
    return this.visual.probes;
  }

  protected get stepBounds(): DrawingBounds {
    return tableBounds();
  }

  protected get stepFocus(): DrawingBounds | null {
    return this.focusBox;
  }

  /** Adds one timestamped step per entry in `steps`. */
  public playSteps(steps: readonly HashTableStep[]): void {
    steps.forEach((step) => this.playStep(step));
  }

  /** Fades every key and `DEL` out of the buckets, without ending the step. */
  public emptyBuckets(): void {
    this.slots.forEach((slot, index) => {
      if (slot.kind !== 'empty') this.changeKey(index, { kind: 'empty' });
    });
  }

  /** Puts the pointer, the wrap arc and the lit buckets back at rest, as a step if `timestamped`. */
  public rest(timestamped: boolean): void {
    const { pointer, target, wrap } = this.visual;
    this.visual = INITIAL_VISUAL_STATE;
    this.focusBox = tableBounds();
    if (pointer.status === 'shown') this.hidePointers(this.view.pointer);
    if (wrap === 'shown') this.fadeWrap('hide');
    if (pointer.status === 'shown') this.highlightBucket(pointer.index, { kind: 'idle' });
    if (target.status === 'remembered') this.highlightBucket(target.index, { kind: 'idle' });
    this.finishSequence(timestamped);
  }

  /** Moves the hidden pointer under bucket `index`, in the colour the next key's pointer fades in with. */
  public parkPointer(index: number): void {
    this.placePointer(this.view.pointer, index);
    this.highlightPointer(this.view.pointer, colorForRole('probe'));
  }

  private playStep(step: HashTableStep): void {
    const { next, pointerTransition, wrapTransition, slotChanges } = advanceVisualState(
      this.visual,
      step
    );
    this.visual = next;
    this.focusBox =
      next.pointer.status === 'shown' ? bucketBounds(next.pointer.index) : tableBounds();

    this.highlightCode(step.line);
    const changed = changedSlot(step);
    if (changed) this.changeKey(changed.index, changed.slot);
    this.fadeWrap(wrapTransition);
    this.movePointerFor(pointerTransition);
    const leads = changed || wrapTransition !== 'unchanged' || pointerTransition.kind !== 'none';
    if (leads) this.finishSequence(false);

    slotChanges.forEach(({ index, prev: before, next: after }) => {
      if (!sameRole(before, after) || changed?.index === index) {
        this.highlightBucket(index, after);
      }
    });
    this.addSequenceAnimation(this.view.wrap.animate());
    this.finishSequence(true);
  }

  /** The pointer's part of a step, which plays with the key and wrap changes before the buckets change. */
  private movePointerFor(transition: PointerTransition): void {
    const { pointer } = this.view;
    switch (transition.kind) {
      case 'none':
        return;
      case 'hide':
        this.hidePointers(pointer);
        return;
      case 'appear':
        this.initialisePointer(pointer, transition.index, colorForRole(transition.role));
        return;
      case 'recolor':
        this.highlightPointer(pointer, colorForRole(transition.role));
        return;
      case 'slide':
        this.movePointer(pointer, transition.index);
        if (transition.colorChanged) this.highlightPointer(pointer, colorForRole(transition.role));
        return;
      default:
        transition satisfies never;
    }
  }

  private fadeWrap(transition: WrapTransition): void {
    switch (transition) {
      case 'unchanged':
        return;
      case 'show':
        this.addSequenceAnimation(this.view.wrap.animate().attr({ opacity: 1 }));
        return;
      case 'hide':
        this.addSequenceAnimation(this.view.wrap.animate().attr({ opacity: 0 }));
        return;
      default:
        transition satisfies never;
    }
  }

  private highlightBucket(index: number, role: SlotVisualRole): void {
    const bucket = this.view.buckets[index];
    switch (role.kind) {
      case 'active':
        this.highlightItem(bucket, colorForRole(role.role), canvasTheme.onAccent);
        break;
      case 'target':
        this.highlightItem(bucket, canvasTheme.pointer, canvasTheme.onAccent);
        break;
      case 'idle':
        this.highlightItem(bucket, canvasTheme.nodeFill, canvasTheme.ink, canvasTheme.ink);
        break;
      default:
        role satisfies never;
    }
    const opacity = keyOpacity(this.slots[index].kind, role.kind !== 'idle');
    this.addSequenceAnimation(bucket.numberTarget.animate(1).attr({ 'fill-opacity': opacity }));
  }

  /** Fades bucket `index`'s key text from what it says now to `slot`, and sets its border. */
  private changeKey(index: number, slot: HashSlot): void {
    const { boxTarget, numberTarget } = this.view.buckets[index];
    const before = keyLook(this.slots[index]);
    const after = keyLook(slot);
    this.slots[index] = slot;
    const appearing = before.label === '';
    this.addSequenceAnimation(
      numberTarget.animate().during((position: number) => {
        const shown = (appearing ? position > 0 : position >= 0.5) ? after : before;
        let opacity = Math.abs(position - 0.5) * 2;
        if (appearing) opacity = position > 0 ? position : 1;
        numberTarget.plain(shown.label).attr({ 'font-size': shown.fontSize, opacity });
        boxTarget.attr('stroke-dasharray', shown.dash);
      })
    );
  }
}
