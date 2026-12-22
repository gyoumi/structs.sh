// Bombadil extractors for the debugger's onboarding tour (react-joyride):
// what it shows (tourChecks.ts), whether the last click should move it on,
// and whether Compile can be clicked.
import { extract, getFingerprint, type Action, type State } from '@antithesishq/bombadil/browser';
import { DEBUGGER_SELECTORS } from './debuggerExtractor.ts';
import {
  clickLabel,
  editorTextOf,
  fingerprintLabel,
  isOnboardingRestart,
  readStoredFiles,
} from './editorExtractor.ts';
import {
  CLOSED_TOUR,
  nextTourModel,
  type TourClick,
  type TourDom,
  type TourModel,
  type TourView,
} from './tourChecks.ts';

export const TOUR_SELECTORS = {
  tooltip: '.react-joyride__tooltip',
  beacon: '.react-joyride__beacon',
  overlay: '.react-joyride__overlay',
} as const;

const labelOf = (el: Element): string | null => fingerprintLabel(getFingerprint(el));

function readTourDom(doc: Document): TourDom {
  const tooltip = doc.querySelector(TOUR_SELECTORS.tooltip);
  return {
    tooltip: tooltip
      ? {
          title: tooltip.querySelector('h4')?.textContent ?? '',
          actions: Array.from(tooltip.querySelectorAll('button[data-action]'), (b) => b.getAttribute('data-action') ?? ''),
        }
      : null,
    beacon: doc.querySelector(TOUR_SELECTORS.beacon) !== null,
    overlay: doc.querySelector(TOUR_SELECTORS.overlay) !== null,
  };
}

/** File names in the tree, except the one Ace shows: clicking that again does not move the tour on (B7). */
function otherFileLabels(state: State): string[] {
  const doc = state.document;
  const stored = readStoredFiles(state.window);
  const text = editorTextOf(doc);
  return Array.from(doc.querySelectorAll(`${DEBUGGER_SELECTORS.fileTree} [data-testid="InsertDriveFileIcon"]`))
    .map((icon) => icon.parentElement?.querySelector('p')?.textContent ?? '')
    .filter((name) => name !== '' && stored[name] !== text);
}

/** Labels of what moves this view of the tour on when clicked. */
function advancingLabels(view: TourView, state: State): string[] {
  const doc = state.document;
  const labels = (selector: string) =>
    Array.from(doc.querySelectorAll(selector), labelOf).filter((l): l is string => l !== null);
  switch (view.status) {
    case 'tooltip':
      return labels(`${TOUR_SELECTORS.tooltip} button[data-action]`);
    case 'beacon':
      return labels(TOUR_SELECTORS.beacon);
    case 'task':
      switch (view.task) {
        case 'openRoot':
          return ['root'];
        case 'openFile':
          return otherFileLabels(state);
        case 'compile':
          return ['Compile'];
        default:
          return view.task satisfies never;
      }
    case 'closed':
    case 'between':
    case 'invalid':
      return [];
    default:
      return view satisfies never;
  }
}

// Module state resets on reload, as the tour does.
let model: TourModel = CLOSED_TOUR;
let advancing: string[] = [];

function tourClickOf(action: Action | null): TourClick {
  if (isOnboardingRestart(action)) return { kind: 'restart' };
  const label = clickLabel(action);
  return label !== null && advancing.includes(label) ? { kind: 'advancing', label } : { kind: 'none' };
}

function nextTour(state: State): TourModel {
  const click = tourClickOf(state.lastAction);
  model = nextTourModel(model, { dom: readTourDom(state.document), click, now: Date.now() });
  advancing = advancingLabels(model.view, state);
  return model;
}

/** The tour as shown, whether it moved on from the last click, and whether the user ended it. */
export const tourCell = extract((state): TourModel => nextTour(state));

/** Whether a click at Compile's centre would reach Compile. */
export const compileReachableCell = extract((state): boolean => {
  const compile = state.document.querySelector(DEBUGGER_SELECTORS.compile);
  if (!compile) return false;
  const rect = compile.getBoundingClientRect();
  const hit = state.document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
  return hit !== null && (hit === compile || compile.contains(hit));
});
