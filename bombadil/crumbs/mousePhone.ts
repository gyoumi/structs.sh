// Pure phone-drawing and viewport-resize helpers for the drawing mouse spec
// on a phone (3a.8e): turning between 390x844, 844x390 and 320x844, scrolling
// off-screen drawings into view, checking that drawing wheel turns never
// scroll window.scrollY across two states, and choosing dead-wheel directions
// that scroll the page on a phone. Registers no extractor; unit tested in
// mousePhone.test.mjs.
import type { Rect } from './cameraFit.ts';
import { wheelShows, type View } from './cameraWatch.ts';
import type { PageScroll } from './reach.ts';

export type Viewport = { width: number; height: number };
export type PhoneSize = 'portrait' | 'landscape' | 'narrow';
export type PendingResize = { size: PhoneSize; hadMoved: boolean; two: boolean };

/** Phone viewport sizes exercised in 3a.8e: portrait, turned landscape, and narrow 320px. */
export const PHONE_SIZES: Readonly<Record<PhoneSize, Viewport>> = {
  portrait: { width: 390, height: 844 },
  landscape: { width: 844, height: 390 },
  narrow: { width: 320, height: 844 },
};

const STAGE_EDGE_PX = 4;
const TALL_STAGE_MARGIN_PX = 40;
const SCROLL_EPS_PX = 0.5;
const LEAK_PX = 1;
const RESIZE_CHANCE = 0.35;

/** Identifies one of the three phone viewport sizes, or null (e.g. desktop). */
export function phoneSizeOf(viewport: Viewport): PhoneSize | null {
  if (viewport.width === PHONE_SIZES.portrait.width && viewport.height === PHONE_SIZES.portrait.height) return 'portrait';
  if (viewport.width === PHONE_SIZES.landscape.width && viewport.height === PHONE_SIZES.landscape.height) return 'landscape';
  if (viewport.width === PHONE_SIZES.narrow.width && viewport.height === PHONE_SIZES.narrow.height) return 'narrow';
  return null;
}

/** Chooses the next phone viewport size: always returns to portrait after landscape or narrow. */
export function nextPhoneSize(viewport: Viewport, times: (word: string) => number, roll: number): PhoneSize {
  const current = phoneSizeOf(viewport);
  if (current === 'landscape' || current === 'narrow') return 'portrait';
  if (times('resize:landscape') === 0) return 'landscape';
  if (times('resize:narrow') === 0) return 'narrow';
  return roll < 0.5 ? 'landscape' : 'narrow';
}

/** Whether to resize on this segment: never on desktop, always back to portrait, else owed or chance. */
export function shouldResize(view: { phone: boolean; viewport: Viewport }, owed: boolean, roll: number): boolean {
  if (!view.phone) return false;
  const current = phoneSizeOf(view.viewport);
  if (current === 'landscape' || current === 'narrow') return true;
  return owed || roll < RESIZE_CHANCE;
}

/**
 * Document y to scroll to before interacting with `stage` on a phone, or null
 * when already comfortably on screen, missing, on desktop, or when the page
 * has no room to scroll toward it.
 */
export function drawingScrollDocY(
  stage: Rect | undefined,
  view: { phone: boolean; scroll: PageScroll },
): number | null {
  if (!view.phone || stage === undefined || view.scroll.max <= SCROLL_EPS_PX) return null;
  const { scroll } = view;
  const fits = stage.height <= scroll.height - STAGE_EDGE_PX * 2;
  const visible = fits
    ? stage.y >= STAGE_EDGE_PX && stage.y + stage.height <= scroll.height - STAGE_EDGE_PX
    : stage.y + stage.height / 2 >= TALL_STAGE_MARGIN_PX && stage.y + stage.height / 2 <= scroll.height - TALL_STAGE_MARGIN_PX;
  if (visible) return null;
  const clippedTop = fits ? stage.y < STAGE_EDGE_PX : stage.y + stage.height / 2 < TALL_STAGE_MARGIN_PX;
  if (clippedTop) {
    return scroll.y > SCROLL_EPS_PX ? Math.max(0, Math.round(stage.y + scroll.y - STAGE_EDGE_PX)) : null;
  }
  return scroll.max - scroll.y > SCROLL_EPS_PX ? Math.round(stage.y + stage.height / 2 + scroll.y) : null;
}

/** Trace words emitted once all drawings have settled after a phone viewport resize. */
export const resizeWords = ({ size, hadMoved, two }: PendingResize): string[] => [
  `resize:${size}`,
  ...(hadMoved ? ['resize:moved'] : []),
  ...(two ? ['resize:two'] : []),
];

export type WheelScrollWatch =
  | { status: 'idle' }
  | { status: 'watching'; drawing: number; scrollY: number; left: number; hadRoom: boolean };

export type WheelScrollEvent =
  | { type: 'wheeled'; drawing: number; scrollY: number; deltaY: number; scroll: PageScroll }
  | { type: 'seen'; scrollY: number }
  | { type: 'reset' };

export type WheelScrollStep = { state: WheelScrollWatch; leaked: string | null; word: string | null };

export const NO_WHEEL_SCROLL: WheelScrollWatch = { status: 'idle' };

/** Watches two states after a wheel turn on a drawing to ensure window.scrollY stays put. */
export function wheelScrollTransition(state: WheelScrollWatch, event: WheelScrollEvent): WheelScrollStep {
  switch (event.type) {
    case 'reset':
      return { state: NO_WHEEL_SCROLL, leaked: null, word: null };
    case 'wheeled': {
      const hadRoom = event.deltaY > 0 ? event.scroll.max - event.scroll.y > LEAK_PX : event.scroll.y > LEAK_PX;
      return {
        state: { status: 'watching', drawing: event.drawing, scrollY: event.scrollY, left: 2, hadRoom },
        leaked: null,
        word: null,
      };
    }
    case 'seen': {
      if (state.status !== 'watching') return { state, leaked: null, word: null };
      if (Math.abs(event.scrollY - state.scrollY) > LEAK_PX) {
        return {
          state: NO_WHEEL_SCROLL,
          leaked: `wheeling over drawing:${state.drawing} scrolled window.scrollY from ${Math.round(state.scrollY)} to ${Math.round(event.scrollY)}`,
          word: null,
        };
      }
      if (state.left <= 1) {
        return { state: NO_WHEEL_SCROLL, leaked: null, word: state.hadRoom ? 'wheel:noPageScroll' : null };
      }
      return { state: { ...state, left: state.left - 1 }, leaked: null, word: null };
    }
    default:
      return event satisfies never;
  }
}

/**
 * Wheel delta for a dead wheel beside a drawing: on desktop keeps -60/60 so a
 * wrong zoom shows; on a phone prefers a direction that both scrolls the page
 * and would zoom a drawing.
 */
export function deadWheelDelta(views: readonly (View | null)[], phone: boolean, scroll: PageScroll): number {
  const showsIn = views.some((v) => wheelShows(v, -60));
  const showsOut = views.some((v) => wheelShows(v, 60));
  if (!phone) return showsIn ? -60 : 60;
  const canDown = scroll.max - scroll.y > LEAK_PX;
  const canUp = scroll.y > LEAK_PX;
  if (canDown && showsOut && !(canUp && showsIn && !showsOut)) return 120;
  if (canUp && showsIn) return -120;
  if (canDown) return 120;
  if (canUp) return -120;
  return showsIn ? -120 : 120;
}
