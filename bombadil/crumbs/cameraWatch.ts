// Where a drawing's camera must be on /crumbs (3a.7c), as a pure reducer for
// cameraExtractor.ts. A drawing's camera is its svg's inline style,
// `translate(Xpx, Ypx) scale(S)`. On arrival, after Run, a swap or `0`, the
// client places it (following): it fits it when it must, so no view can be
// asked of it here (cameraFit.ts checks it at rest). Once a zoom or pan key
// moved it, it stays exactly where the keys left it (moved). A zoom multiplies
// the scale by 1.2 or 1/1.2, held to at most 3 and at least the smaller of 0.3
// and the scale it had, about the stage's centre; a pan moves it 40px. A key
// pressed from following while a run plays may start from the place the state
// before showed, or from one a step later (guessed); the next views seen say
// which, a later place only when the run did go a step on. cameraDifference compares the watch with the page; viewToLeave
// says what a refit must change. Unit tested in Node.

export type View = { x: number; y: number; scale: number };
/** up is w (Y+40), down s (Y-40), left a (X+40), right d (X-40). */
export type CameraKey = 'zoomIn' | 'zoomOut' | 'fit' | 'up' | 'down' | 'left' | 'right';
type Size = { width: number; height: number };

export type CameraWatch =
  /** The client places it: no view can be asked of it but at rest (fitDifference). */
  | { status: 'following' }
  /** A key moved it: it must show exactly `view`. */
  | { status: 'moved'; view: View }
  /** Moved by a key from following while a run played: `view` is from where the state before showed it; `from` that place. */
  | { status: 'guessed'; view: View; from: View };

export type CameraEvent =
  /** Arrival, Run, a swap. */
  | { type: 'refitted' }
  /** A key on this drawing. shown: its view in the state before; size: the stage's; playing: a run played, so it may have gone a step on. */
  | { type: 'keyed'; key: CameraKey; shown: View; size: Size; playing: boolean }
  /** The view the page shows. stepped: the run went a step on as the key landed, so the key may have started from a later place. */
  | { type: 'seen'; view: View | null; stepped: boolean };

export const FOLLOWING: CameraWatch = { status: 'following' };

const ZOOM = 1.2;
const MOST = 3;
const LEAST = 0.3;
const PAN = 40;

/** The view after a zoom or pan key; the same object when a zoom is at its limit. */
export function movedBy(view: View, key: Exclude<CameraKey, 'fit'>, size: Size): View {
  switch (key) {
    case 'zoomIn':
    case 'zoomOut': {
      const wanted = view.scale * (key === 'zoomIn' ? ZOOM : 1 / ZOOM);
      const scale = Math.min(MOST, Math.max(Math.min(LEAST, view.scale), wanted));
      if (scale === view.scale) return view;
      const ratio = scale / view.scale;
      const [cx, cy] = [size.width / 2, size.height / 2];
      return { x: cx - (cx - view.x) * ratio, y: cy - (cy - view.y) * ratio, scale };
    }
    case 'up':
      return { ...view, y: view.y + PAN };
    case 'down':
      return { ...view, y: view.y - PAN };
    case 'left':
      return { ...view, x: view.x + PAN };
    case 'right':
      return { ...view, x: view.x - PAN };
    default:
      return key satisfies never;
  }
}

/** Whether two views are the same as the style shows them: X and Y within 0.05, the scale within 0.0005. */
export const sameView = (a: View, b: View): boolean =>
  Math.abs(a.x - b.x) <= 0.05 && Math.abs(a.y - b.y) <= 0.05 && Math.abs(a.scale - b.scale) <= 0.0005;

/** A zoom or pan key. */
function keyed(state: CameraWatch, key: Exclude<CameraKey, 'fit'>, event: Extract<CameraEvent, { type: 'keyed' }>): CameraWatch {
  switch (state.status) {
    case 'following': {
      // The client stops following even at a limit.
      const view = movedBy(event.shown, key, event.size);
      return event.playing ? { status: 'guessed', view, from: event.shown } : { status: 'moved', view };
    }
    case 'moved': {
      const view = movedBy(state.view, key, event.size);
      return view === state.view ? state : { status: 'moved', view };
    }
    case 'guessed': {
      const view = movedBy(state.view, key, event.size);
      return view === state.view ? state : { ...state, view };
    }
    default:
      return state satisfies never;
  }
}

export function cameraTransition(state: CameraWatch, event: CameraEvent): CameraWatch {
  switch (event.type) {
    case 'refitted':
      return state.status === 'following' ? state : FOLLOWING;
    case 'keyed':
      if (event.key === 'fit') return state.status === 'following' ? state : FOLLOWING;
      return keyed(state, event.key, event);
    case 'seen':
      if (state.status !== 'guessed' || event.view === null) return state;
      if (sameView(event.view, state.view)) return { status: 'moved', view: state.view };
      // Nothing moved yet: the page still shows where the key started from.
      if (sameView(event.view, state.from)) return state;
      // It followed a step first, then the key moved it from there; with no step gone it is just wrong.
      return event.stepped ? { status: 'moved', view: event.view } : state;
    default:
      return event satisfies never;
  }
}

/**
 * The view a refit (Run, a swap, `0`) must take a drawing away from: where the keys
 * left it. Null when no key moved it, or when they left it where the client
 * last placed it (fitted), as a refit may well place it there again.
 */
export function viewToLeave(watch: CameraWatch, fitted: View | null): View | null {
  switch (watch.status) {
    case 'following':
      return null;
    case 'moved':
    case 'guessed':
      return fitted !== null && sameView(watch.view, fitted) ? null : watch.view;
    default:
      return watch satisfies never;
  }
}

const round = (n: number): string => String(Number(n.toPrecision(6)));
/** A view in words, as the style says it. */
export const viewText = (view: View): string => `translate(${round(view.x)}px, ${round(view.y)}px) scale(${round(view.scale)})`;

/** How the page's view differs from the watch, in words; null when it matches. */
export function cameraDifference(watch: CameraWatch, seen: View | null): string | null {
  const shows = seen === null ? 'it has no view in its style' : `it shows ${viewText(seen)}`;
  switch (watch.status) {
    case 'following':
      return seen === null ? `The drawing should be placed by the client, but ${shows}` : null;
    case 'moved':
      return seen !== null && sameView(seen, watch.view) ? null : `The drawing should show ${viewText(watch.view)} as the keys left it, but ${shows}`;
    case 'guessed':
      return `The drawing should show ${viewText(watch.view)} (or the same keys from a step later), still from ${viewText(watch.from)}, but ${shows}`;
    default:
      return watch satisfies never;
  }
}
