// Reads the game on /crumbs for the swapping spec (3a.2): the slots (value,
// lock and aria-pressed), the live line after them, the drawings and readouts,
// the tries and the Run, Skip and Share buttons (swapChecks.ts, SeenPlay); and
// where each slot is, where its value sits and where it can be clicked. Class
// names are hashed by CSS modules, so parts are found by role, label, id and
// position, never by class.
import { isShown } from '../shared/opacity.ts';
import { clickTarget, type ClickTarget } from '../visualiser/clickTarget.ts';
import { CRUMBS_PATH, slotOf, textOf } from './crumbsPage.ts';
import type { Box, Drawing, Readout, SeenPlay, SeenSlot, Shown } from './swapChecks.ts';

/** What the live line reads as when there is no `<p aria-live="polite">` right after the slots. */
const NO_LIVE_LINE = '(no live line after the slots)';
const TRIES_LABEL = 'crumbs-tries-label';
const SCORE_LABEL = 'crumbs-score-label';

/** The group of slots, or null. */
const crumbArray = (doc: Document): Element | null => doc.querySelector('main [role="group"][aria-label="Crumb array"]');
const slotButtons = (group: Element): HTMLButtonElement[] => Array.from(group.querySelectorAll<HTMLButtonElement>(':scope > button'));

/** The texts an svg shows, left to right (then top to bottom). None when the svg itself, or anything around it, is not shown. */
function drawingOf(doc: Document, svg: SVGSVGElement, win: Window): Drawing {
  const texts = Array.from(svg.querySelectorAll('text'))
    .filter((text) => isShown(text, doc.body, win) && text.getBoundingClientRect().width > 0)
    .map((text) => {
      const box = text.getBoundingClientRect();
      return { label: textOf(text), x: box.left + box.width / 2, y: box.top + box.height / 2 };
    })
    .sort((a, b) => a.x - b.x || a.y - b.y);
  return { id: svg.id, labels: texts.map((text) => text.label) };
}

/** The outputs named by a label element (aria-labelledby), but for Tries left and Score. */
function readoutsOf(doc: Document): Readout[] {
  return Array.from(doc.querySelectorAll('main output[aria-labelledby]')).flatMap((output) => {
    const id = output.getAttribute('aria-labelledby') ?? '';
    if (id === TRIES_LABEL || id === SCORE_LABEL) return [];
    return [{ label: textOf(doc.getElementById(id)), value: textOf(output) }];
  });
}

/** Whether a button with this exact text is in the game, and enabled. */
function buttonShown(doc: Document, text: string): Shown {
  const button = Array.from(doc.querySelectorAll<HTMLButtonElement>('main button')).find((el) => textOf(el) === text);
  return button === undefined ? 'missing' : button.disabled ? 'off' : 'on';
}

/** A slot's value, lock and aria-pressed. A number that is not shown says so in the value, so it differs. */
function seenSlot(doc: Document, win: Window, button: HTMLButtonElement): SeenSlot {
  const number = button.querySelector(':scope > span');
  const { value, locked } = slotOf(button);
  const isNumberShown = number !== null && isShown(number, doc.body, win);
  return { value: isNumberShown ? value : `${value} (not shown)`, locked, pressed: button.getAttribute('aria-pressed') };
}

/** The game /crumbs shows, or null off /crumbs or when it shows no slots. */
export function readPlay(doc: Document, win: Window): SeenPlay | null {
  if (win.location.pathname !== CRUMBS_PATH) return null;
  const group = crumbArray(doc);
  if (group === null) return null;
  const live = group.nextElementSibling;
  const score = doc.querySelector(`main output[aria-labelledby="${SCORE_LABEL}"], main output[aria-label="Score"]`);
  return {
    slots: slotButtons(group).map((button) => seenSlot(doc, win, button)),
    announced: live?.tagName === 'P' && live.getAttribute('aria-live') === 'polite' ? textOf(live) : NO_LIVE_LINE,
    drawings: Array.from(doc.querySelectorAll<SVGSVGElement>('main svg[id$="canvas"]:not([id$="code-canvas"])'), (svg) => drawingOf(doc, svg, win)),
    readouts: readoutsOf(doc),
    triesLeft: textOf(doc.querySelector(`main output[aria-labelledby="${TRIES_LABEL}"]`)),
    chips: Array.from(doc.querySelectorAll('main ol[aria-label="Tries"] > li'), (chip) => textOf(chip)),
    run: buttonShown(doc, 'Run'),
    skip: buttonShown(doc, 'Skip'),
    share: buttonShown(doc, 'Share'),
    score: score === null ? null : textOf(score),
  };
}

const boxOf = (el: Element | null): Box => {
  if (el === null) return { left: NaN, top: NaN, right: NaN, bottom: NaN };
  const { left, top, right, bottom } = el.getBoundingClientRect();
  return { left, top, right, bottom };
};

/** A slot on screen: its box, its value's box, and where it can be clicked. */
export type SlotSpot = {
  slot: Box;
  value: Box;
  /** Where to click it, locked slots too (a click there must do nothing); null when covered or off screen. */
  target: ClickTarget | null;
  /** Whether it can be clicked as a free slot: enabled, on screen and not covered. */
  clickable: boolean;
};

/** Every slot of the game on screen, in order; empty when there is none. */
export function slotSpots(doc: Document, win: Window): SlotSpot[] {
  const group = win.location.pathname === CRUMBS_PATH ? crumbArray(doc) : null;
  if (group === null) return [];
  return slotButtons(group).map((button) => ({
    slot: boxOf(button),
    // The number is the span that slides when two values swap.
    value: boxOf(button.querySelector(':scope > span')),
    target: clickTarget(doc, win, button, true),
    clickable: clickTarget(doc, win, button) !== null,
  }));
}
