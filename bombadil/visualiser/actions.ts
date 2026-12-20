// Guided Bombadil actions for the visualiser shell. Instead of clicking
// anything on the page, they pick operations, type numbers the inputs expect
// (and some they don't), run them, seek along the timeline slider, and drive
// playback, data, zoom and theme controls. An open speed menu or dialog takes
// priority so a popup never strands the run.
import {
  actions,
  extract,
  getFingerprint,
  weighted,
  type ActionTemplate,
  type Fingerprint,
} from '@antithesishq/bombadil/browser';
import { reload, waitOnce } from '@antithesishq/bombadil/browser/defaults/actions';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { isDisabledControl, operationInputs, operationsCell, SELECTORS } from './extractors.ts';

type ClickTarget = { fingerprint: Fingerprint; point: { x: number; y: number } };

type ClickTargets = {
  opRadios: ClickTarget[];
  opInputs: ClickTarget[];
  keypadButtons: ClickTarget[];
  submitButtons: ClickTarget[];
  playbackButtons: ClickTarget[];
  sliderTargets: ClickTarget[];
  speedOptions: ClickTarget[];
  dataActionButtons: ClickTarget[];
  zoomButtons: ClickTarget[];
  themeButtons: ClickTarget[];
  shortcutsButtons: ClickTarget[];
  dialogButtons: ClickTarget[];
};

/** Where to click an element: its centre, if that is on screen and not covered. */
function clickTarget(doc: Document, win: Window, element: Element): ClickTarget | null {
  if (isDisabledControl(element)) return null;
  const style = win.getComputedStyle(element);
  if (style.display === 'none' || style.visibility === 'hidden') return null;
  if (parseFloat(style.opacity || '1') <= 0) return null;
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  if (x < 0 || y < 0 || x >= win.innerWidth || y >= win.innerHeight) return null;
  const hit = doc.elementFromPoint(x, y);
  if (!hit || (hit !== element && !element.contains(hit))) return null;
  return { fingerprint: getFingerprint(element), point: { x, y } };
}

const SLIDER_TRACK = '[data-slot="slider"] [data-slot="slider-track"]';
const SLIDER_PARTS =
  '[data-slot="slider-control"], [data-slot="slider-track"], [data-slot="slider-indicator"], [data-slot="slider-thumb"]';
const SCRUB_FRACTIONS = [0.25, 0.5, 0.75];

/** Points a quarter, half and three quarters along each enabled timeline slider track. */
function sliderTargets(doc: Document, win: Window): ClickTarget[] {
  const targets: ClickTarget[] = [];
  for (const track of Array.from(doc.querySelectorAll(SLIDER_TRACK))) {
    const root = track.closest('[data-slot="slider"]');
    if (!root || isDisabledControl(root) || isDisabledControl(track)) continue;
    const style = win.getComputedStyle(track);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    const y = rect.top + rect.height / 2;
    for (const fraction of SCRUB_FRACTIONS) {
      const x = rect.left + rect.width * fraction;
      if (x < 0 || y < 0 || x >= win.innerWidth || y >= win.innerHeight) continue;
      const hit = doc.elementFromPoint(x, y);
      const part = hit?.closest(SLIDER_PARTS) ?? null;
      if (!part || !root.contains(part)) continue;
      targets.push({ fingerprint: getFingerprint(track), point: { x, y } });
    }
  }
  return targets;
}

/** Every clickable target in the visualiser shell, grouped by what it does. */
const clickableTargets = extract((state): ClickTargets => {
  const doc = state.document;
  const targetsOf = (elements: Iterable<Element>): ClickTarget[] => {
    const targets: ClickTarget[] = [];
    for (const element of elements) {
      const target = clickTarget(doc, state.window, element);
      if (target) targets.push(target);
    }
    return targets;
  };
  const all = (selector: string) => Array.from(doc.querySelectorAll(selector));
  const ops = SELECTORS.operations;
  const section = doc.querySelector(ops);
  const frame = doc.querySelector(SELECTORS.drawing)?.parentElement ?? null;
  const dataButtons = Array.from(frame?.querySelectorAll('button') ?? []).filter(
    (button) => button.closest('[aria-label="Zoom"]') === null,
  );
  return {
    opRadios: targetsOf(all(`${ops} [role="radio"]`)),
    opInputs: targetsOf(section ? operationInputs(section) : []),
    keypadButtons: targetsOf(all('[aria-label="Number keys"] button')),
    submitButtons: targetsOf(all(`${ops} button[type="submit"]`)),
    playbackButtons: targetsOf(all(`${SELECTORS.playback} button, ${SELECTORS.speed}`)),
    sliderTargets: sliderTargets(doc, state.window),
    speedOptions: targetsOf(all('[role="listbox"] [role="option"]')),
    dataActionButtons: targetsOf(dataButtons),
    zoomButtons: targetsOf(all('[aria-label="Zoom"] button')),
    themeButtons: targetsOf(all('button[aria-label="Dark mode"]')),
    shortcutsButtons: targetsOf(all('button[aria-label="Keyboard shortcuts"]')),
    dialogButtons: targetsOf(all(`${SELECTORS.dialog} button`)),
  };
});

const clicksOn = (pick: (targets: ClickTargets) => ClickTarget[]) =>
  actions(() =>
    pick(clickableTargets.current).map(
      ({ fingerprint, point }): ActionTemplate => ({ Click: { fingerprint, point } }),
    ),
  );

const ENTER: ActionTemplate = { PressKey: { code: 13 } };
const BACKSPACE: ActionTemplate = { PressKey: { code: 8 } };
const ESCAPE: ActionTemplate = { PressKey: { code: 27 } };

const typeMatching = (pattern: string): ActionTemplate => ({
  TypeText: { text: { Regexp: pattern } },
});

/** Lists of values: mostly valid, sometimes a single value or something out of range. */
const typeValues = weighted([
  [6, typeMatching('[0-9]{1,2}(,[0-9]{1,2}){1,3}')],
  [3, typeMatching('[0-9]{1,2}')],
  [2, typeMatching('(-[0-9]{1,2}|[0-9]{3}|abc)')],
  [3, ENTER],
  [2, BACKSPACE],
]);

/** One value or index: mostly valid, with the 0 and 99 boundaries and some invalid text. */
const typeNumber = weighted([
  [6, typeMatching('[0-9]{1,2}')],
  [2, typeMatching('(0|99)')],
  [2, typeMatching('(-[0-9]|100|[0-9]\\.[0-9]|abc)')],
  [3, ENTER],
  [2, BACKSPACE],
]);

/** Typing into whichever operation input has focus, shaped by what it takes. */
const typing = actions(() => {
  const focused = operationsCell.current.inputs.find((input) => input.focused);
  if (!focused) return [];
  return (focused.kind === 'values' ? typeValues : typeNumber).generate();
});

const isSpeedTrigger = ({ fingerprint }: ClickTarget) =>
  fingerprint.role === 'combobox' || fingerprint.accessibleName === 'Speed';

const inputFocused = () => operationsCell.current.inputs.some((input) => input.focused);

const popupOpen = () => {
  const targets = clickableTargets.current;
  return targets.speedOptions.length > 0 || targets.dialogButtons.length > 0;
};

/** An open speed menu or dialog: choose from it, or close it with Escape. */
const popupActions = weighted([
  [10, clicksOn((t) => t.speedOptions)],
  [10, clicksOn((t) => t.dialogButtons)],
  [3, ESCAPE],
]);

const shellActions = weighted([
  // Operations: choose one, fill its inputs by keypad or typing, run it.
  [12, clicksOn((t) => t.opRadios)],
  [12, clicksOn((t) => t.opInputs)],
  [30, typing],
  [14, clicksOn((t) => t.keypadButtons)],
  [16, clicksOn((t) => t.submitButtons)],
  // Playback, and the speed menu, which stays clickable while the transport is idle.
  [16, clicksOn((t) => t.playbackButtons.filter((target) => !isSpeedTrigger(target)))],
  [4, clicksOn((t) => t.playbackButtons.filter(isSpeedTrigger))],
  // Seek along the timeline, mid-run or after it completes.
  [6, clicksOn((t) => t.sliderTargets)],
  // New, Clear and Copy link.
  [10, clicksOn((t) => t.dataActionButtons)],
  // Zoom, theme and the shortcuts dialog.
  [5, clicksOn((t) => t.zoomButtons)],
  [3, clicksOn((t) => t.themeButtons)],
  [1, clicksOn((t) => t.shortcutsButtons)],
  // Let animations run, and now and then start over.
  [3, waitOnce],
  [1, reload],
]);

const withPopup = weighted([
  [8, popupActions],
  [1, shellActions],
]);

// Clicking anything else moves focus off the input, so typing goes first.
const withFocusedInput = weighted([
  [3, typing],
  [2, shellActions],
]);

/** The visualiser shell's action generator: popups, then typing, then the shell's controls. */
export const visualiserActions: ActionGenerator<ActionTemplate> = actions(() => {
  if (popupOpen()) return withPopup.generate();
  if (inputFocused()) return withFocusedInput.generate();
  return shellActions.generate();
});
