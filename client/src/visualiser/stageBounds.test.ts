import { describe, expect, it } from 'vitest';
import { nodeDiameter } from '@/visualiser-src/common/constants';
import { fitView, MIN_READABLE_SCALE, type FitOptions, type View } from './stageBounds';

/**
 * fitView at a smallest scale ("A smallest size for lists and hash tables" in 11b, section 28 of
 * docs/structs-compiler.md). A drawing that fits at or above `minScale` is fitted as before. A bigger one is drawn at
 * `minScale` and panned, sideways and up and down, only the ways it doesn't fit. With a focus,
 * the focus stays in view and is centred when it would leave; with no focus and no fitted view
 * yet, the drawing starts from its top-left; it never pans past the drawing's ends. A focus outside a drawing that is
 * panned, such as a node about to appear, moves the end on its side out to it. One outside a drawing that fits changes nothing.
 *
 * The stage here is 1000 × 800 with no insets unless a test says so, so the side padding is
 * min(56, 5% of 1000) = 50 and the top and bottom padding min(56, 8% of 800) = 56.
 */

const show = (value: unknown) => JSON.stringify(value);

const VIEWPORT = { width: 1000, height: 800 };
const UNFITTED: View = { status: 'unfitted' };
const MIN_SCALE = 0.5;

const options = (extra: Partial<FitOptions> = {}): FitOptions => ({
  mode: 'always',
  transition: 'instant',
  insetTop: 0,
  insetRight: 0,
  minScale: MIN_SCALE,
  ...extra,
});

const fitted = (x: number, y: number, scale = MIN_SCALE): View => ({
  status: 'fitted',
  x,
  y,
  scale,
  transition: 'instant',
});

const focusBox = (x: number, y: number) => ({ x, y, width: 52, height: 52 });

/** x, y and scale rounded to 0.01, for comparing whole views. */
const roundedView = (view: View) =>
  view.status === 'fitted'
    ? {
        x: Math.round(view.x * 100) / 100,
        y: Math.round(view.y * 100) / 100,
        scale: Math.round(view.scale * 1000) / 1000,
      }
    : view;

describe('MIN_READABLE_SCALE', () => {
  it('is 24.33 / nodeDiameter: a node as wide as in a 6-node list on a 390px phone', () => {
    expect(
      MIN_READABLE_SCALE,
      `stageBounds.MIN_READABLE_SCALE should be exported as 24.33 / nodeDiameter (${24.33 / nodeDiameter})`
    ).toBe(24.33 / nodeDiameter);
  });
});

describe('fitView: a drawing that fits at or above minScale', () => {
  it.each([
    {
      label: 'a small drawing (drawn at the 1.25 cap)',
      box: { x: 0, y: 0, width: 400, height: 300 },
    },
    { label: 'a drawing that fits at 0.5625', box: { x: 10, y: 20, width: 1600, height: 1000 } },
  ])('is fitted and centred as with no minScale: $label', ({ box }) => {
    const withMin = fitView(UNFITTED, box, VIEWPORT, options());
    const without = fitView(UNFITTED, box, VIEWPORT, options({ minScale: 0 }));
    expect(
      roundedView(withMin),
      `fitView(unfitted, ${show(box)}, 1000 × 800, minScale 0.5) should equal the fit with no minScale`
    ).toEqual(roundedView(without));
    expect(
      withMin.status === 'fitted' && withMin.scale >= MIN_SCALE,
      `fitView(${show(box)}) scale ${show(roundedView(withMin))} should be at least minScale`
    ).toBe(true);
  });

  it.each([
    {
      label: 'that would still fit with the focus, but smaller',
      box: { x: 0, y: 0, width: 400, height: 300 },
      focus: focusBox(800, 100),
    },
    {
      label: 'that would be too big with the focus to its right',
      box: { x: 10, y: 20, width: 1600, height: 1000 },
      focus: focusBox(3000, 100),
    },
    {
      label: 'that would be too big with the focus below it',
      box: { x: 10, y: 20, width: 1600, height: 1000 },
      focus: focusBox(20, 3000),
    },
  ])('ignores a focus outside a drawing $label', ({ box, focus }) => {
    const withFocus = fitView(UNFITTED, box, VIEWPORT, options({ focus }));
    const without = fitView(UNFITTED, box, VIEWPORT, options());
    expect(
      roundedView(withFocus),
      `fitView(unfitted, ${show(box)}, 1000 × 800, minScale 0.5, focus ${show(focus)}): the drawing fits, so the view should be the one with no focus`
    ).toEqual(roundedView(without));
  });
});

describe('fitView: a wide, short drawing pans sideways (as before)', () => {
  // 4000 × 400 at (100, 50) would fit at 0.225, so it's drawn at 0.5: 2000 wide, 200 tall.
  // Sideways it can go from x = 50 − 0.5·100 = 0 (left end at the padding) to
  // x = 1000 − 50 − 0.5·4100 = −1100 (right end at the padding). It fits up and down, so it's
  // centred: y = 400 − 0.5·(50 + 200) = 275.
  const WIDE = { x: 100, y: 50, width: 4000, height: 400 };
  const cases: {
    label: string;
    prev: View;
    focus?: ReturnType<typeof focusBox>;
    want: { x: number; y: number };
  }[] = [
    {
      label: 'no focus, not fitted yet: from its left end',
      prev: UNFITTED,
      want: { x: 0, y: 275 },
    },
    {
      label: 'a focus at x 2000, not fitted yet: focus centred',
      prev: UNFITTED,
      focus: focusBox(2000, 100),
      want: { x: -513, y: 275 },
    },
    {
      label: 'a focus near the right end: stops at the right end',
      prev: UNFITTED,
      focus: focusBox(4000, 100),
      want: { x: -1100, y: 275 },
    },
    {
      label: 'a focus near the left end: stops at the left end',
      prev: UNFITTED,
      focus: focusBox(120, 100),
      want: { x: 0, y: 275 },
    },
    {
      // The right end is now the focus's, 4252: x = 1000 − 50 − 0.5·4252 = −1176.
      label: 'a focus past the right end: stops at the end of the focus',
      prev: UNFITTED,
      focus: focusBox(4200, 100),
      want: { x: -1176, y: 275 },
    },
    {
      // The left end is now the focus's, −100: x = 50 + 0.5·100 = 100.
      label: 'a focus before the left end: stops at the start of the focus',
      prev: UNFITTED,
      focus: focusBox(-100, 100),
      want: { x: 100, y: 275 },
    },
    {
      label: 'a focus still in view: stays put',
      prev: fitted(-513, 275),
      focus: focusBox(2200, 100),
      want: { x: -513, y: 275 },
    },
    {
      label: 'a focus leaving the right edge: centred on it',
      prev: fitted(-513, 275),
      focus: focusBox(3000, 100),
      want: { x: -1013, y: 275 },
    },
    {
      label: 'no focus, already fitted: keeps the same centre',
      prev: fitted(-513, 275),
      want: { x: -513, y: 275 },
    },
  ];
  it.each(cases)('$label', ({ prev, focus, want }) => {
    const view = fitView(prev, WIDE, VIEWPORT, options({ focus }));
    expect(
      roundedView(view),
      `fitView(${show(prev)}, ${show(WIDE)}, 1000 × 800, minScale 0.5, focus ${show(focus ?? null)})`
    ).toEqual({ ...want, scale: MIN_SCALE });
  });
});

describe('fitView: a tall, narrow drawing pans up and down', () => {
  // 300 × 3000 at (20, 40) would fit at about 0.233, so it's drawn at 0.5: 150 wide, 1500 tall.
  // The stage has a 100px inset at the top (the data actions), so the visible part is 700 tall
  // with its middle at y 450, and the top and bottom padding is min(56, 8% of 700) = 56.
  // Up and down it can go from y = 100 + 56 − 0.5·40 = 136 (top end at the padding below the
  // inset) to y = 800 − 56 − 0.5·3040 = −776 (bottom end at the padding). Sideways it fits, and
  // keeps today's left end: x = 50 − 0.5·20 = 40.
  const TALL = { x: 20, y: 40, width: 300, height: 3000 };
  const INSET = { insetTop: 100 };
  const cases: {
    label: string;
    prev: View;
    focus?: ReturnType<typeof focusBox>;
    want: { x: number; y: number };
  }[] = [
    {
      label: 'no focus, not fitted yet (just opened): from its top end',
      prev: UNFITTED,
      want: { x: 40, y: 136 },
    },
    {
      label: 'a focus at y 1500, not fitted yet: focus centred',
      prev: UNFITTED,
      focus: focusBox(20, 1500),
      want: { x: 40, y: -313 },
    },
    {
      label: 'a focus near the bottom end: stops at the bottom end',
      prev: UNFITTED,
      focus: focusBox(20, 2960),
      want: { x: 40, y: -776 },
    },
    {
      label: 'a focus near the top end: stops at the top end',
      prev: UNFITTED,
      focus: focusBox(20, 40),
      want: { x: 40, y: 136 },
    },
    {
      // The bottom end is now the focus's, 3152: y = 800 − 56 − 0.5·3152 = −832.
      label: 'a focus past the bottom end: stops at the end of the focus',
      prev: UNFITTED,
      focus: focusBox(20, 3100),
      want: { x: 40, y: -832 },
    },
    {
      // The top end is now the focus's, −100: y = 100 + 56 + 0.5·100 = 206.
      label: 'a focus above the top end: stops at the start of the focus',
      prev: UNFITTED,
      focus: focusBox(20, -100),
      want: { x: 40, y: 206 },
    },
    {
      label: 'a focus still in view: stays put',
      prev: fitted(40, -313),
      focus: focusBox(20, 1700),
      want: { x: 40, y: -313 },
    },
    {
      label: 'a focus leaving the bottom edge: centred on it',
      prev: fitted(40, -313),
      focus: focusBox(20, 2400),
      want: { x: 40, y: -763 },
    },
    {
      label: 'a focus above the top edge: centred on it',
      prev: fitted(40, -763),
      focus: focusBox(20, 1500),
      want: { x: 40, y: -313 },
    },
    {
      label: 'a focus in view at another scale: centred on it',
      prev: fitted(40, 0, 0.3),
      focus: focusBox(20, 1500),
      want: { x: 40, y: -313 },
    },
    {
      label: 'no focus, already fitted: keeps the same centre',
      prev: fitted(40, -313),
      want: { x: 40, y: -313 },
    },
  ];
  it.each(cases)('$label', ({ prev, focus, want }) => {
    const view = fitView(prev, TALL, VIEWPORT, options({ ...INSET, focus }));
    expect(
      roundedView(view),
      `fitView(${show(prev)}, ${show(TALL)}, 1000 × 800 with insetTop 100, minScale 0.5, focus ${show(focus ?? null)})`
    ).toEqual({ ...want, scale: MIN_SCALE });
  });
});

describe('fitView: a drawing too big both ways pans both ways', () => {
  // 3000 × 3000 at (0, 0), drawn at 0.5: x from 50 to 950 − 1500 = −550, y from 56 to
  // 744 − 1500 = −756.
  const BIG = { x: 0, y: 0, width: 3000, height: 3000 };
  it.each([
    {
      label: 'no focus, not fitted yet: from its top-left',
      focus: undefined,
      want: { x: 50, y: 56 },
    },
    {
      label: 'a focus at the far corner: stops at the bottom-right ends',
      focus: focusBox(2500, 2500),
      want: { x: -550, y: -756 },
    },
    {
      label: 'a focus in the middle: centred on it',
      focus: focusBox(1500, 1500),
      want: { x: -263, y: -363 },
    },
  ])('$label', ({ focus, want }) => {
    const view = fitView(UNFITTED, BIG, VIEWPORT, options({ focus }));
    expect(
      roundedView(view),
      `fitView(unfitted, ${show(BIG)}, 1000 × 800, minScale 0.5, focus ${show(focus ?? null)})`
    ).toEqual({ ...want, scale: MIN_SCALE });
  });

  it('moves smoothly from a fitted view when asked to, and at once from an unfitted one', () => {
    const smooth = fitView(
      fitted(50, 56),
      BIG,
      VIEWPORT,
      options({ transition: 'smooth', focus: focusBox(2500, 2500) })
    );
    const first = fitView(
      UNFITTED,
      BIG,
      VIEWPORT,
      options({ transition: 'smooth', focus: focusBox(2500, 2500) })
    );
    expect(
      [
        smooth.status === 'fitted' && smooth.transition,
        first.status === 'fitted' && first.transition,
      ],
      'fitView(…, transition smooth) from a fitted view, then from an unfitted one'
    ).toEqual(['smooth', 'instant']);
  });
});
