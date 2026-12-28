// New data, then an operation on it while it is still fading in (B1). The
// fade lasts 400ms and random actions seldom run a delete or rotation within
// it and then leave the drawing alone, so newThenRun does it in one go: choose
// the operation, click New, wait part of the fade, run it on a value (or
// index) just drawn, skip to its end and wait until the fade is over. The
// settled drawing must then be valid, as after any other run.
import { actions, extract, registerCustomAction } from '@antithesishq/bombadil/browser';
import { customActionOf } from '../shared/actionOf.ts';
import { buttonLabel } from './buttonLabel.ts';
import { dataActionButtonsOf, labelOf, operationInputs, SELECTORS } from './extractors.ts';
import { classifyVisualiserInputKind } from './parsers.ts';

const NEW_THEN_RUN = 'newThenRun';

/** When the fade is over, in ms after New, with some slack. */
const FADE_OVER_MS = 450;
/** How far into the fade the operation runs, in ms. */
const RUN_AFTER_MS = [30, 150, 280] as const;
/** Which of the values drawn it runs on: the first, second or fourth, going round. */
const PICKS = [0, 1, 3] as const;

const PLAYBACK_BUTTONS = `${SELECTORS.playback} button`;
const OPERATION_RADIOS = `${SELECTORS.operations} [role="radio"]`;

const INTEGER = /^\d{1,2}$/;

/** The whole numbers the drawing shows, in the order drawn. */
const drawnValues = (doc: Document): string[] =>
  Array.from(doc.querySelectorAll(`${SELECTORS.drawing} svg text`), (text) => text.textContent?.trim() ?? '').filter(
    (text) => INTEGER.test(text),
  );

const newThenRun = registerCustomAction(
  NEW_THEN_RUN,
  async (doc: Document, win: Window, operation: string, waitMs: number, pick: number) => {
    const page = win as Window & typeof globalThis;
    const wait = (ms: number) => new Promise<void>((resolve) => page.setTimeout(resolve, ms));
    // React commits what was typed or chosen before the next step reads it.
    const committed = () =>
      new Promise<void>((resolve) => page.requestAnimationFrame(() => page.requestAnimationFrame(() => resolve())));
    const radio = Array.from(doc.querySelectorAll<HTMLElement>(OPERATION_RADIOS)).find(
      (candidate) => candidate.textContent?.trim() === operation,
    );
    radio?.click();
    await committed();
    dataActionButtonsOf(doc)[0]?.click();
    const loadedAt = page.performance.now();
    await wait(waitMs);
    const section = doc.querySelector(SELECTORS.operations);
    const values = drawnValues(doc);
    const at = values.length > 0 ? pick % values.length : 0;
    const setValue = Object.getOwnPropertyDescriptor(page.HTMLInputElement.prototype, 'value')?.set;
    for (const input of section ? operationInputs(section) : []) {
      const kind = classifyVisualiserInputKind(input.getAttribute('inputmode'), labelOf(doc, input));
      setValue?.call(input, kind === 'index' ? String(at) : (values[at] ?? ''));
      input.dispatchEvent(new page.Event('input', { bubbles: true }));
    }
    await committed();
    section?.querySelector('form')?.requestSubmit();
    await committed();
    Array.from(doc.querySelectorAll<HTMLElement>(PLAYBACK_BUTTONS))
      .find((button) => buttonLabel(doc, button) === 'Skip to the end')
      ?.click();
    await wait(FADE_OVER_MS - (page.performance.now() - loadedAt));
  },
);

/** The names of the operations that can be chosen now. */
const operationNames = extract((state): string[] =>
  Array.from(state.document.querySelectorAll(OPERATION_RADIOS), (radio) => radio.textContent?.trim() ?? ''),
);

/** newThenRun with `hiding`, the names of operations that hide a shape: a node, an edge or a marker. */
export const newThenRunActions = (hiding: readonly string[]) =>
  actions(() =>
    operationNames.current
      .filter((name) => hiding.includes(name))
      .flatMap((name) => RUN_AFTER_MS.flatMap((waitMs) => PICKS.map((pick) => newThenRun(name, waitMs, pick)))),
  );

/** Whether the last action was newThenRun, so the drawing now shows other data than before it. */
export const wasNewThenRun = extract((state): boolean => customActionOf(state.lastAction)?.name === NEW_THEN_RUN);
