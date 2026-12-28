import { describe, expect, it } from 'vitest';
import { tableBounds } from '@/visualiser-src/hash-table-visualiser/util/layout';
import { fitView, MIN_READABLE_SCALE, type FitOptions, type View } from './stageBounds';

/**
 * fitView with `insetRightUntil` ("A row on a phone" in 11d, section 28 of docs/structs-compiler.md): the buttons that
 * zoom take `insetRight` off the stage's right, but only down to that height. A drawing that would be smaller than
 * `minScale` beside them is drawn at `minScale` under them when it fits there in the stage's whole width, with 2px or
 * more either side, and nothing moves it. Otherwise it is panned, as in stageBounds.test.ts.
 *
 * The stage here is 360 × 350, with 50 off the top and 60 off the right down to 150, unless a test says so. So:
 * - Beside the buttons it is 300 wide with a side padding of 15, and a drawing up to 270 / 0.5 = 540 wide fits.
 * - Under them it is 360 wide, and one up to (360 − 4) / 0.5 = 712 wide fits, centred on x 180.
 * - The top and bottom padding is 8% of 300 = 24, so the margin is 12: from y 162 to y 338 there is room for one
 *   176 / 0.5 = 352 tall. It is centred on y 200, or lower if its top would be above 162.
 */

const show = (value: unknown) => JSON.stringify(value);

const VIEWPORT = { width: 360, height: 350 };
const UNFITTED: View = { status: 'unfitted' };
const MIN_SCALE = 0.5;

const options = (extra: Partial<FitOptions> = {}): FitOptions => ({
  mode: 'always',
  transition: 'instant',
  insetTop: 50,
  insetRight: 60,
  insetRightUntil: 150,
  minScale: MIN_SCALE,
  ...extra,
});

/** A view that has the top left of `box` at (`left`, `top`) on the stage. */
const viewWith = (
  box: { x: number; y: number },
  left: number,
  top: number,
  scale = MIN_SCALE
): View => ({
  status: 'fitted',
  x: left - scale * box.x,
  y: top - scale * box.y,
  scale,
  transition: 'instant',
});

const boxOf = (width: number, height: number) => ({ x: 40, y: 20, width, height });

const round = (value: number) => Math.round(value * 100) / 100;

/** Where `view` puts `box` on the stage, and at what scale, rounded to 0.01. */
const placed = (view: View, box: { x: number; y: number; width: number; height: number }) =>
  view.status === 'fitted'
    ? {
        left: round(view.x + view.scale * box.x),
        right: round(view.x + view.scale * (box.x + box.width)),
        top: round(view.y + view.scale * box.y),
        bottom: round(view.y + view.scale * (box.y + box.height)),
        scale: Math.round(view.scale * 1000) / 1000,
      }
    : view;

const sentence = (
  box: object,
  extra: Partial<FitOptions> = {},
  prev: View = UNFITTED,
  viewport = VIEWPORT
) =>
  `fitView(${show(prev)}, ${show(box)}, ${viewport.width} × ${viewport.height}, insetTop 50, insetRight 60 until 150, minScale 0.5${Object.keys(extra).length > 0 ? `, but ${show(extra)}` : ''})`;

describe('fitView: a drawing too wide beside the buttons, that fits under them', () => {
  it.each([
    {
      label: 'just too wide beside them',
      box: boxOf(542, 100),
      want: { left: 44.5, right: 315.5, top: 175, bottom: 225 },
    },
    {
      label: 'as wide as fits, with 2px either side',
      box: boxOf(712, 100),
      want: { left: 2, right: 358, top: 175, bottom: 225 },
    },
    {
      label: 'whose top is just at the margin when centred',
      box: boxOf(600, 152),
      want: { left: 30, right: 330, top: 162, bottom: 238 },
    },
    {
      label: 'that would come too near the buttons when centred, so it goes lower',
      box: boxOf(600, 200),
      want: { left: 30, right: 330, top: 162, bottom: 262 },
    },
    {
      label: 'as tall as fits',
      box: boxOf(600, 352),
      want: { left: 30, right: 330, top: 162, bottom: 338 },
    },
  ])('is centred in the whole width at minScale: $label', ({ box, want }) => {
    expect(
      placed(fitView(UNFITTED, box, VIEWPORT, options()), box),
      `${sentence(box)}: where the drawing is on the stage`
    ).toEqual({ ...want, scale: MIN_SCALE });
  });

  it('goes under the buttons of a short stage', () => {
    // 190 tall below the top inset, so the margin is 7.6 and there is room from 157.6 to 232.4.
    const short = { width: 360, height: 240 };
    const box = boxOf(600, 100);
    expect(
      placed(fitView(UNFITTED, box, short, options()), box),
      `${sentence(box, {}, UNFITTED, short)}: centred up and down it would start at 120, beside the buttons, so its top should be at 150 + 7.6`
    ).toEqual({ left: 30, right: 330, top: 157.6, bottom: 207.6, scale: MIN_SCALE });
  });

  it.each([
    { label: 'at its left end', focus: { x: 40, y: 20, width: 60, height: 60 } },
    { label: 'at its right end', focus: { x: 680, y: 20, width: 60, height: 60 } },
  ])('is not moved by a focus $label, wherever it was before', ({ focus }) => {
    const box = boxOf(700, 100);
    const still = placed(fitView(UNFITTED, box, VIEWPORT, options()), box);
    const from = [UNFITTED, viewWith(box, -80, 175), viewWith(box, 100, 175)];
    expect(
      from.map((prev) => placed(fitView(prev, box, VIEWPORT, options({ focus })), box)),
      `${sentence(box, { focus })}, then from two views panned to the right and to the left: each the view with no focus`
    ).toEqual(from.map(() => still));
  });
});

describe('fitView: a drawing that does not fit under the buttons either is panned', () => {
  // Beside the buttons, from the padding of 15 on the left, and centred up and down on y 200.
  it.each([
    { label: 'less than 2px either side', box: boxOf(714, 100), top: 175, viewport: VIEWPORT },
    { label: 'just too tall for under them', box: boxOf(600, 354), top: 111.5, viewport: VIEWPORT },
    {
      label: 'just too tall for under them on a short stage',
      box: boxOf(600, 151),
      top: 107.25,
      viewport: { width: 360, height: 240 },
    },
  ])('from its left end: $label', ({ box, top, viewport }) => {
    const view = placed(fitView(UNFITTED, box, viewport, options()), box);
    expect(
      'left' in view && { left: view.left, top: view.top, scale: view.scale },
      `${sentence(box, {}, UNFITTED, viewport)}: where its top left is on the stage`
    ).toEqual({ left: 15, top, scale: MIN_SCALE });
  });

  it('keeps a node about to appear in view when there is no room for it under them', () => {
    const box = boxOf(700, 100);
    const focus = { x: 760, y: 40, width: 52, height: 52 };
    const prev = viewWith(box, 5, 175);
    const view = placed(
      fitView(prev, box, VIEWPORT, options({ mode: 'if-overflowing', focus })),
      focus
    );
    expect(
      'right' in view && view.left >= 0 && view.right <= 300,
      `${sentence(box, { mode: 'if-overflowing', focus }, prev)}: the drawing fits under the buttons, but not with the node at x 760 to 812, so the stage should pan to the node. The node is at ${show(view)}, and should be between 0 and 300`
    ).toBe(true);
  });
});

describe('fitView: what is as before', () => {
  it('a drawing that just fits beside the buttons at minScale is centred beside them', () => {
    const box = boxOf(540, 100);
    expect(
      placed(fitView(UNFITTED, box, VIEWPORT, options()), box),
      `${sentence(box)}: centred on x 150, the middle of the 300 beside the buttons`
    ).toEqual({ left: 15, right: 285, top: 175, bottom: 225, scale: MIN_SCALE });
  });

  it('with no insetRightUntil the buttons take the right of the whole stage, and the drawing is panned', () => {
    const box = boxOf(600, 100);
    expect(
      placed(fitView(UNFITTED, box, VIEWPORT, options({ insetRightUntil: undefined })), box),
      `${sentence(box, { insetRightUntil: undefined })}: from its left end, at the padding of 15`
    ).toEqual({ left: 15, right: 315, top: 175, bottom: 225, scale: MIN_SCALE });
  });

  it('with no insetRightUntil a view that has the drawing under the buttons is not kept', () => {
    const box = boxOf(600, 100);
    const prev = viewWith(box, 30, 175);
    const extra = { mode: 'if-overflowing' as const, insetRightUntil: undefined };
    expect(
      placed(fitView(prev, box, VIEWPORT, options(extra)), box),
      `${sentence(box, extra, prev)}: it can go from 285 at its right end to 15 at its left, so 30 becomes 15`
    ).toEqual({ left: 15, right: 315, top: 175, bottom: 225, scale: MIN_SCALE });
  });

  it.each<FitOptions['mode']>(['always', 'if-overflowing'])(
    'with no minScale the drawing shrinks to fit beside the buttons (%s)',
    (mode) => {
      const box = boxOf(600, 100);
      const extra = { mode, minScale: undefined };
      const prev = viewWith(box, 30, 175);
      // 270 / 600 = 0.45, centred on (150, 200).
      expect(
        placed(fitView(prev, box, VIEWPORT, options(extra)), box),
        `${sentence(box, extra, prev)}: 270 wide, centred beside the buttons`
      ).toEqual({ left: 15, right: 285, top: 177.5, bottom: 222.5, scale: 0.45 });
    }
  );
});

describe("fitView 'if-overflowing': a view that has the drawing under the buttons", () => {
  const overflowing = options({ mode: 'if-overflowing', transition: 'smooth' });
  // 350 × 50 on the stage, so it would be put at (5, 175).
  const box = boxOf(700, 100);

  it.each([
    { label: 'not centred', left: 4, top: 180 },
    { label: '2px from the left', left: 2, top: 180 },
    { label: '2px from the right', left: 8, top: 180 },
    { label: 'right under the buttons', left: 5, top: 150 },
    { label: 'at the bottom margin', left: 5, top: 288 },
  ])('is kept: $label', ({ left, top }) => {
    const prev = viewWith(box, left, top);
    expect(
      fitView(prev, box, VIEWPORT, overflowing),
      `${sentence(box, { mode: 'if-overflowing' }, prev)}: the drawing is at (${left}, ${top}) to (${left + 350}, ${top + 50}), inside the room under the buttons, so the same view should come back`
    ).toBe(prev);
  });

  it.each([
    { label: 'less than 2px from the left', left: 1, top: 180 },
    { label: 'less than 2px from the right', left: 9, top: 180 },
    { label: 'partly beside the buttons', left: 5, top: 149 },
    { label: 'past the bottom margin', left: 5, top: 290 },
  ])('is not kept, and the drawing is centred again: $label', ({ left, top }) => {
    const prev = viewWith(box, left, top);
    const view = fitView(prev, box, VIEWPORT, overflowing);
    expect(
      [placed(view, box), view.status === 'fitted' && view.transition],
      `${sentence(box, { mode: 'if-overflowing', transition: 'smooth' }, prev)}: the drawing was at (${left}, ${top}), outside the room under the buttons`
    ).toEqual([{ left: 5, right: 355, top: 175, bottom: 225, scale: MIN_SCALE }, 'smooth']);
  });
});

describe("fitView 'if-overflowing': zooming in once the drawing left is smaller", () => {
  // No insets and 1000 × 800, as in stageBounds.test.ts: the padding is 50 at the sides and 56 up and down.
  const wide = { width: 1000, height: 800 };
  const plain = { mode: 'if-overflowing', insetTop: 0, insetRight: 0 } as const;
  const desktop = options({ ...plain, insetRightUntil: undefined, transition: 'smooth' });

  it('refits a drawing at minScale that now fits at a bigger scale, though it is all in view', () => {
    const box = boxOf(1000, 100);
    const prev = viewWith(box, 100, 100);
    const view = fitView(prev, box, wide, desktop);
    expect(
      [placed(view, box), view.status === 'fitted' && view.transition],
      `fitView(${show(prev)}, ${show(box)}, 1000 × 800, no insets, minScale 0.5, if-overflowing, smooth): it fits at 900 / 1000`
    ).toEqual([{ left: 50, right: 950, top: 355, bottom: 445, scale: 0.9 }, 'smooth']);
  });

  it.each([
    { label: 'minScale is the biggest scale it fits at', width: 1800, scale: 0.5, minScale: 0.5 },
    { label: 'its scale is above minScale already', width: 1000, scale: 0.6, minScale: 0.5 },
    { label: 'there is no minScale', width: 1000, scale: 0.5, minScale: undefined },
  ])('keeps the view when $label', ({ width, scale, minScale }) => {
    const box = boxOf(width, 100);
    const prev = viewWith(box, 50, 100, scale);
    expect(
      fitView(prev, box, wide, { ...desktop, minScale }),
      `fitView(${show(prev)}, ${show(box)}, 1000 × 800, no insets, minScale ${minScale}, if-overflowing): the drawing is all in view, so the same view should come back`
    ).toBe(prev);
  });
});

describe("a hash table's row with its wrap arc on phones", () => {
  // The stage's real sizes: the phone's width less 28, and what 42svh comes to.
  const phone = {
    insetTop: 56,
    insetRight: 58,
    insetRightUntil: 151,
    minScale: MIN_READABLE_SCALE,
  };

  it.each([
    { screen: '390x844', width: 362, height: 354.5 },
    { screen: '375x667', width: 347, height: 280 },
    { screen: '360x740', width: 332, height: 310.8 },
  ])('fits under the buttons of a $screen phone', ({ screen, width, height }) => {
    const row = tableBounds();
    const view = placed(fitView(UNFITTED, row, { width, height }, options(phone)), row);
    expect(
      'left' in view && {
        centred: Math.abs(view.left + view.right - width) < 0.05,
        inside: view.left >= 2 && view.right <= width - 2 && view.top > 151 && view.bottom < height,
      },
      `the row ${show(row)} on a ${screen} phone, whose stage is ${width} × ${height}: it should be centred, 2px or more from the sides, and between 151 (under the buttons) and ${height}. It is at ${show(view)}`
    ).toEqual({ centred: true, inside: true });
  });

  it('is panned on a 320x568 phone', () => {
    const row = tableBounds();
    const view = placed(fitView(UNFITTED, row, { width: 292, height: 280 }, options(phone)), row);
    expect(
      'left' in view && view.left,
      `the row ${show(row)} on a 320x568 phone, whose stage is 292 × 280: too wide, so its left end should be at the padding, 5% of 292 − 58. It is at ${show(view)}`
    ).toBeCloseTo(11.7, 1);
  });
});
