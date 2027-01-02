// DOM focus and Speed-menu readers for the `linked-list-index-drift` keyboard
// spec: maps `document.activeElement` to every `DriftStop` (header,
// OperationBuilder select/inputs/Add/Clear/Remove buttons, drawing, playback
// toolbar, slider, Speed, Run, Skip, Share) and checks its visible focus ring.
// Registers no Bombadil extractor.
import { isShown } from '../shared/opacity.ts';
import { LABELS, textOf, type CrumbsTargets } from './crumbsPage.ts';
import { draftOpOf, validateQueue, type DriftGameStatus } from './driftChecks.ts';
import { driftStopsOf, type DriftFocusWatch, type DriftStop, type SeenDriftFocus } from './driftFocusWatch.ts';
import type { SeenDriftPage } from './driftPage.ts';
import { DRIFT_START } from './driftPlan.ts';
import type { DriftWatch } from './driftWatch.ts';
import { drawsRing, type RingKind } from './focusRing.ts';
import type { PageScroll } from './reach.ts';
import { DRAWINGS } from './reachPage.ts';
import type { SpeedKeys } from './speedKeys.ts';
import { gameButton } from './swapPage.ts';

export type DriftKeyModel = {
  path: string; arrival: string | null; driftRequested: boolean; loading: boolean; status: DriftGameStatus; triesCount: number;
  seen: SeenDriftPage | null; move: string | null; activity: string | null;
  progress: string | null; activeRun: string | null; skipPending: string | null; scoringRun: string | null;
  skipUnreachable: string | null;
  editorDifference: string | null; readoutDifference: string | null; readoutRegressed: string | null;
  drawingDifference: string | null; scoreDifference: string | null; triesWrong: string | null;
  focus: DriftFocusWatch; stops: DriftStop[]; focusSeen: boolean;
  speedKeys: SpeedKeys; speedMove: string | null; speedDifference: string | null;
  focusMove: string | null; focusDifference: string | null;
  thrownOff: string | null; alerts: string[]; blocked: boolean; phone: boolean; scroll: PageScroll;
  runScroll: string | null; runnerDifference: string | null; targets: CrumbsTargets;
  waitFor: 'crumb' | 'check' | 'scroll' | null; did: string[];
};

const ABOUT = 'header button[aria-label="About Structs CRUMBS"]';
const TOGGLE = 'header button[aria-label="Dark mode"]';
const HOME = `header a[aria-label="${LABELS.home}"]`;
const BUILDER = 'main [role="group"][aria-label="Operation builder"]';
const TOOLBAR = 'main [role="toolbar"][aria-label="Playback"]';
const SPEED = 'main [aria-label="Speed"]';

const ringOn = (doc: Document, win: Window, el: Element, kind: RingKind): boolean =>
  isShown(el, doc.body, win) && drawsRing(win.getComputedStyle(el), kind);

function isInView(win: Window, el: Element): boolean {
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < win.innerHeight && rect.right > 0 && rect.left < win.innerWidth;
}

function driftStopOf(doc: Document, el: Element): DriftStop | null {
  if (el.matches('header button') && textOf(el) === LABELS.goBack) return 'goBack';
  if (el.matches(HOME)) return 'home';
  if (el.matches(ABOUT)) return 'about';
  if (el.matches(TOGGLE)) return 'theme';
  if (el.matches(`${BUILDER} select[aria-label="Operation"]`)) return 'kind';
  if (el.matches(`${BUILDER} input[aria-label="Value"]`)) return 'value';
  if (el.matches(`${BUILDER} input[aria-label="Index"]`)) return 'index';
  if (el === gameButton(doc, 'Add operation')) return 'add';
  if (el === gameButton(doc, 'Clear operations')) return 'clear';
  const removeBtns = Array.from(
    doc.querySelectorAll('main ol[aria-label="Operation list"] > li'),
    (li) => li.querySelector('button'),
  );
  const remIdx = removeBtns.indexOf(el as HTMLButtonElement);
  if (remIdx >= 0) return `remove:${remIdx}`;
  if (Array.from(doc.querySelectorAll(DRAWINGS)).indexOf(el) === 0) return 'drawing:0';
  if (el.closest(TOOLBAR) !== null) return 'toolbar';
  if (el.matches('main input[type="range"]')) return 'slider';
  if (el.matches(SPEED)) return 'speed';
  if (el === gameButton(doc, 'Run')) return 'run';
  if (el === gameButton(doc, 'Skip')) return 'skip';
  if (el === gameButton(doc, 'Share')) return 'share';
  return null;
}

/** Reads the currently focused `DriftStop` (or `'other'`/`null`), whether its focus ring is drawn, and whether it lies in view. */
export function readDriftFocus(doc: Document, win: Window): SeenDriftFocus {
  const el = doc.activeElement;
  if (el === null || el === doc.body || el === doc.documentElement) {
    return { stop: null, label: '', ring: false };
  }
  const stop = driftStopOf(doc, el);
  const label = el.getAttribute('aria-label') ?? textOf(el).slice(0, 60);
  if (stop === null) {
    return {
      stop: 'other',
      label: `${el.tagName.toLowerCase()} ${label}`.trim(),
      ring: ringOn(doc, win, el, 'outline'),
      inView: isInView(win, el),
    };
  }
  const ringed = stop === 'slider' && el.parentElement !== null ? el.parentElement : el;
  return {
    stop,
    label,
    ring: ringOn(doc, win, ringed, stop === 'drawing:0' ? 'inset' : 'outline'),
    inView: isInView(win, ringed),
  };
}

/** Computes the current DOM Tab stops from the independent DriftWatch and draft editor state. */
export function driftStopsNow(
  watch: DriftWatch,
  seen: SeenDriftPage | null,
  prev: DriftStop[],
): DriftStop[] {
  if (watch.status === 'away' || watch.status === 'loading') return [];
  if (watch.status === 'scoring') return prev;
  const loaded = watch.status !== 'ready' || watch.drawingFinal;
  if (watch.status === 'running' || watch.status === 'over') {
    return driftStopsOf({
      game: watch.status,
      kind: 'insert',
      addEnabled: false,
      clearEnabled: false,
      removeCount: 0,
      loaded,
      runEnabled: false,
    });
  }
  const q = validateQueue(DRIFT_START.length, watch.ops);
  const kind = seen?.editor.kind ?? 'insert';
  const addEnabled =
    seen !== null &&
    q.status === 'valid' &&
    draftOpOf(kind, seen.editor.valueInput, seen.editor.indexInput, q.endLength).ok;
  return driftStopsOf({
    game: 'ready',
    kind,
    addEnabled,
    clearEnabled: watch.ops.length > 0,
    removeCount: watch.ops.length,
    loaded,
    runEnabled: watch.ops.length > 0 && q.status === 'valid',
  });
}
