import { describe, expect, it } from 'vitest';
import type { Bounds, DrawnArea } from './drawnArea';
import { homeView } from './homeView';
import type { Size, View } from './viewState';

// The locked view of a drawing, from the middle of its nodes and the bounds of
// all of it (drawnArea.test.ts checks those two): the largest scale from 25%
// to 100% at which the bounds fit what the pane shows, centred on the nodes'
// middle, moved as little as needed to keep the bounds in view.
//
// What a pane shows at 100%: the viewBox is 2 * max(side, 500) on each side and
// the svg fits all of it, so the axis with more units per px sets both.
//   489x350 (1280x800): viewBox 1000x1000, 1000/350 units per px -> 1397.142857 x 1000
//   364x638 (phone):    viewBox 1000x1276, 1000/364 units per px -> 1000 x 1752.747253
//   799x600 (1900x1300): viewBox 1598x1200, 2 units per px       -> 1598 x 1200
const DESKTOP = Object.freeze({ width: 489, height: 350 });
const PHONE = Object.freeze({ width: 364, height: 638 });
const LARGE = Object.freeze({ width: 799, height: 600 });
const DESKTOP_WIDE = (489 * 1000) / 350;
const PHONE_HIGH = (638 * 1000) / 364;

type Span = [low: number, high: number];
/** A drawing whose nodes' middle is (x, y), and whose bounds are `across` by `down`. */
const area = (
  x: number,
  y: number,
  across: Span,
  down: Span,
  covered: readonly Bounds[] = []
): DrawnArea => ({
  centre: { x, y },
  bounds: { left: across[0], right: across[1], top: down[0], bottom: down[1] },
  covered,
});
/** Nine nodes 200 apart, with a name under the first. */
const NINE = area(800, 0, [-70, 1710], [-140, 170]);
const at = (x: number, y: number, scale = 100): View => ({ center: { x, y }, scale });

const describeDrawing = (drawn: DrawnArea | null, pane: Size): string => {
  const shown = `in a ${pane.width}x${pane.height} pane`;
  if (drawn === null) return `nothing drawn ${shown}`;
  const { centre, bounds } = drawn;
  return `bounds ${bounds.left}..${bounds.right} x ${bounds.top}..${bounds.bottom} with the nodes' middle at (${centre.x}, ${centre.y}) ${shown}`;
};

/** homeView on frozen copies, so a write to its input throws. */
const homeOf = (drawn: DrawnArea | null, pane: Size) =>
  homeView(
    drawn &&
      Object.freeze({
        centre: Object.freeze({ ...drawn.centre }),
        bounds: Object.freeze({ ...drawn.bounds }),
        covered: Object.freeze(drawn.covered.map((box) => Object.freeze({ ...box }))),
      }),
    Object.freeze({ ...pane })
  );

type Case = { name: string; drawn: DrawnArea | null; pane: Size; expected: View; why: string };

const CASES: Case[] = [
  // A drawing that fits at 100% round its nodes' middle is shown exactly as before.
  {
    name: 'a drawing off the origin that fits is at its middle',
    drawn: area(300, 325, [130, 510], [-40, 720]),
    pane: DESKTOP,
    expected: at(300, 325),
    why: 'its bounds are inside -398.6..998.6 x -175..825, what the pane shows round (300, 325)',
  },
  ...[DESKTOP, PHONE, LARGE].flatMap((pane) => [
    {
      name: `one node in ${pane.width}x${pane.height}`,
      drawn: area(0, 0, [-60, 110], [-140, 60]),
      pane,
      expected: at(0, 0),
      why: 'one node needs 170x200',
    },
    {
      name: `two nodes with a name in ${pane.width}x${pane.height}`,
      drawn: area(100, 0, [-70, 310], [-140, 170]),
      pane,
      expected: at(100, 0),
      why: 'the bounds fit round the middle (100, 0) in the smallest pane',
    },
  ]),
  // The edge of fitting at 100%.
  {
    name: 'a drawing 1397 wide just fits',
    drawn: area(580.5, 0, [-118, 1279], [-140, 170]),
    pane: DESKTOP,
    expected: at(580.5, 0),
    why: 'its 1397 is under the 1397.14 shown',
  },
  {
    name: 'a drawing 1398 wide just does not',
    drawn: area(581, 0, [-118, 1280], [-140, 170]),
    pane: DESKTOP,
    expected: at(581, 0, (100 * DESKTOP_WIDE) / 1398),
    why: 'it zooms out to 1397.14 / 1398',
  },
  {
    name: 'a drawing 1000 high just fits',
    drawn: area(0, 400, [-60, 110], [-140, 860]),
    pane: DESKTOP,
    expected: at(0, 360),
    why: 'it fills the 1000 shown only round 360; round 400 its top would be cut off',
  },
  {
    name: 'a drawing 1001 high just does not',
    drawn: area(0, 400.5, [-60, 110], [-140, 861]),
    pane: DESKTOP,
    expected: at(0, 360.5, 100000 / 1001),
    why: 'it zooms out to 1000 / 1001 round the middle of its bounds',
  },
  // Too big for 100%.
  {
    name: 'a tall drawing',
    drawn: area(0, 450, [-60, 110], [-140, 960]),
    pane: DESKTOP,
    expected: at(0, 410, 100 / 1.1),
    why: 'it is 1100 high; at 90.9% the pane shows 1536.9 wide, so x keeps the middle 0',
  },
  {
    name: 'a column of nine on a phone',
    drawn: area(0, 800, [-60, 110], [-140, 1660]),
    pane: PHONE,
    expected: at(0, 760, (100 * PHONE_HIGH) / 1800),
    why: 'it is 1800 high and the phone shows 1752.75',
  },
  {
    name: 'nine in a row at 1280x800',
    drawn: NINE,
    pane: DESKTOP,
    expected: at(820, 0, (100 * DESKTOP_WIDE) / 1780),
    why: '1397.14 of the 1780 fit, 78.5%, round their middle 820; y keeps the middle 0',
  },
  {
    name: 'nine in a row on a phone',
    drawn: NINE,
    pane: PHONE,
    expected: at(820, 0, 100000 / 1780),
    why: '1000 of 1780 fit, 56.2%',
  },
  {
    name: 'nine in a row at 1900x1300',
    drawn: NINE,
    pane: LARGE,
    expected: at(820, 0, 159800 / 1780),
    why: '1598 of 1780 fit, 89.8%',
  },
  {
    name: 'a drawing much wider on the right of its nodes',
    drawn: area(500, 0, [-60, 1382], [-140, 170]),
    pane: DESKTOP,
    expected: at(661, 0, (100 * DESKTOP_WIDE) / 1442),
    why: 'it is 1442 wide, so it takes the middle of its bounds, 661, not of its nodes',
  },
  // A drawing that fits but not round its nodes' middle moves only as far as it must.
  ...[
    { x: 450, to: 1310 - DESKTOP_WIDE / 2, why: '450 is left of 611.43' },
    { x: 750, to: -60 + DESKTOP_WIDE / 2, why: '750 is right of 638.57' },
    { x: 620, to: 620, why: '620 is between them, though not the middle 625' },
  ].map(({ x, to, why }) => ({
    name: `a wide drawing with its nodes' middle at x ${x}`,
    drawn: area(x, 0, [-60, 1310], [-140, 60]),
    pane: DESKTOP,
    expected: at(to, 0),
    why: `the bounds fit only with the centre in 611.43..638.57, and ${why}`,
  })),
  ...[
    { y: 300, to: 350, why: '300 is above 350' },
    { y: 490, to: 360, why: '490 is below 360' },
    { y: 352, to: 352, why: '352 is between them, though not the middle 355' },
  ].map(({ y, to, why }) => ({
    name: `a tall drawing with its nodes' middle at y ${y}`,
    drawn: area(0, y, [-60, 110], [-140, 850]),
    pane: DESKTOP,
    expected: at(0, to),
    why: `the bounds fit only with the centre in 350..360, and ${why}`,
  })),
  // Never below 25%.
  {
    name: 'too big for 25% on both axes',
    drawn: area(2900, 2800, [-60, 5910], [-140, 5860]),
    pane: DESKTOP,
    expected: at(2925, 2860, 25),
    why: 'it is more than the 5588.6 x 4000 shown at 25%, so it is centred on the middle of its bounds',
  },
  {
    name: 'too wide for 25%',
    drawn: area(2900, 0, [-60, 5910], [-140, 60]),
    pane: DESKTOP,
    expected: at(2925, 0, 25),
    why: "x is too wide even at 25% so it takes the middle of the bounds; y fits round the nodes' middle 0",
  },
  // Nothing to fit.
  ...[
    DESKTOP,
    PHONE,
    LARGE,
    { width: 0, height: 0 },
    { width: 0, height: 350 },
    { width: 489, height: 0 },
  ].map((pane) => ({
    name: `nothing in ${pane.width}x${pane.height}`,
    drawn: null,
    pane,
    expected: at(0, 0),
    why: 'nothing is drawn',
  })),
  ...[
    { width: 0, height: 350 },
    { width: 489, height: 0 },
    { width: 0, height: 0 },
  ].flatMap((pane) => [
    {
      name: `a small drawing in ${pane.width}x${pane.height}`,
      drawn: area(100, 50, [-60, 310], [-140, 160]),
      pane,
      expected: at(100, 50),
      why: "nothing is shown, so nothing is fitted: the nodes' middle at 100%",
    },
    {
      name: `a huge drawing in ${pane.width}x${pane.height}`,
      drawn: area(2900, 0, [-60, 5910], [-140, 60]),
      pane,
      expected: at(2900, 0),
      why: "nothing is shown, so even a huge drawing is at 100% on its nodes' middle",
    },
  ]),
];

describe('homeView: worked examples', () => {
  it.each(CASES)('$name', ({ drawn, pane, expected, why }) => {
    const home = homeOf(drawn, pane);
    const context = describeDrawing(drawn, pane);
    expect(
      home.scale,
      `${context}: the scale should be ${expected.scale}% because ${why}`
    ).toBeCloseTo(expected.scale, 6);
    expect(
      home.center.x,
      `${context}: the centre x should be ${expected.center.x} because ${why}`
    ).toBeCloseTo(expected.center.x, 6);
    expect(
      home.center.y,
      `${context}: the centre y should be ${expected.center.y} because ${why}`
    ).toBeCloseTo(expected.center.y, 6);
  });

  it('a drawing that fits is at exactly 100% on exactly its middle, not a float near it', () => {
    const { drawn, pane, expected } = CASES[0];
    expect(
      homeOf(drawn, pane),
      `${describeDrawing(drawn, pane)} fits, so it should look exactly as it did before the view could zoom out`
    ).toEqual(expected);
  });
});

// A sweep over random drawings and panes ----------------------------------------

/** Park-Miller: the same numbers for the same seed. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

/** What the pane shows at `scale`, in drawing units. */
function shownAt(pane: Size, scale: number): Size {
  const units = Math.max(
    (2 * Math.max(pane.width, 500)) / pane.width,
    (2 * Math.max(pane.height, 500)) / pane.height
  );
  return { width: (pane.width * units * 100) / scale, height: (pane.height * units * 100) / scale };
}

const next = random(50);
const int = (from: number, to: number) => from + Math.floor(next() * (to - from + 1));
const SWEEP = Array.from({ length: 600 }, () => {
  const side = () => (next() < 0.08 ? 0 : int(80, 2200));
  const pane = { width: side(), height: side() };
  /** Bounds a node's 108 or more long, holding the nodes' middle anywhere at least 54 in. */
  const span = (): [number, Span] => {
    const low = int(-3000, 3000);
    const high = low + int(108, [600, 3000, 12000][int(0, 2)]);
    return [int(low + 54, high - 54), [low, high]];
  };
  const [[x, across], [y, down]] = [span(), span()];
  const box = (cx: number, cy: number): Bounds => ({
    left: Math.max(across[0] + 6, cx - 54),
    right: Math.min(across[1] - 6, cx + 54),
    top: Math.max(down[0] + 6, cy - 54),
    bottom: Math.min(down[1] - 6, cy + 54),
  });
  const covered: Bounds[] = [
    box(across[0] + 60, down[0] + 60),
    box(across[1] - 60, down[0] + 60),
    box(across[1] - 60, down[1] - 60),
  ];
  const drawn = area(x, y, across, down, covered);
  return { pane, drawn, home: homeOf(drawn, pane) };
});
const MEASURED = SWEEP.filter(({ pane }) => pane.width > 0 && pane.height > 0);
const slack = (size: number) => 1e-6 * Math.max(1, size);

const isCovered = (covered: readonly Bounds[], pane: Size, view: View): boolean => {
  const shown = shownAt(pane, view.scale);
  const units = shown.width / pane.width;
  const eps = 1e-6 * units;
  const [right, top, bottom] = [
    view.center.x + shown.width / 2,
    view.center.y - shown.height / 2,
    view.center.y + shown.height / 2,
  ];
  return covered.some(
    (b) =>
      (b.right > right - 50 * units + eps && b.top < top + 50 * units - eps) ||
      (b.right > right - 60 * units + eps && b.bottom > bottom - 40 * units + eps)
  );
};

describe('homeView: 600 random drawings and panes', () => {
  it('the sweep mixes drawings that fit, drawings that do not, and drawings too big for 25%', () => {
    const count = (matches: (scale: number) => boolean) =>
      MEASURED.filter(({ home }) => matches(home.scale)).length;
    expect(MEASURED.length, 'the sweep should measure most of its 600 cases').toBeGreaterThan(400);
    expect(
      count((scale) => scale > 25 && scale < 100),
      'the sweep should include over 50 drawings that need zooming out'
    ).toBeGreaterThan(50);
    expect(
      count((scale) => scale === 100),
      'the sweep should include over 50 drawings that fit at 100%'
    ).toBeGreaterThan(50);
    expect(
      count((scale) => scale === 25),
      'the sweep should include over 10 drawings at the 25% limit'
    ).toBeGreaterThan(10);
  });

  it('the scale is 25..100, and nothing is NaN or Infinity', () => {
    SWEEP.forEach(({ drawn, pane, home }) => {
      const context = describeDrawing(drawn, pane);
      expect(
        [home.scale, home.center.x, home.center.y].every(Number.isFinite),
        `${context}: the view ${JSON.stringify(home)} should be finite`
      ).toBe(true);
      expect(home.scale, `${context}: the scale should be at least 25%`).toBeGreaterThanOrEqual(25);
      expect(home.scale, `${context}: the scale should be at most 100%`).toBeLessThanOrEqual(100);
    });
  });

  it('above 25% the whole drawing is in view', () => {
    MEASURED.filter(({ home }) => home.scale > 25).forEach(({ drawn, pane, home }) => {
      const view = shownAt(pane, home.scale);
      const { left, right, top, bottom } = drawn.bounds;
      const inside =
        left >= home.center.x - view.width / 2 - slack(view.width) &&
        right <= home.center.x + view.width / 2 + slack(view.width) &&
        top >= home.center.y - view.height / 2 - slack(view.height) &&
        bottom <= home.center.y + view.height / 2 + slack(view.height);
      expect(
        inside,
        `${describeDrawing(drawn, pane)}, shown at ${home.scale}% round (${home.center.x}, ${home.center.y}) as ${view.width}x${view.height}: the bounds should be wholly in view`
      ).toBe(true);
    });
  });

  it('below 100% at least one axis of the available region is full', () => {
    const insetsList = [
      { right: 0, top: 0, bottom: 0 },
      { right: 60, top: 0, bottom: 0 },
      { right: 0, top: 50, bottom: 40 },
    ];
    MEASURED.filter(({ home }) => home.scale < 100).forEach(({ drawn, pane, home }) => {
      const view = shownAt(pane, home.scale);
      const units = view.width / pane.width;
      const { left, right, top, bottom } = drawn.bounds;
      const fillsOne = insetsList.some((insets) => {
        const w = Math.max(1, pane.width - insets.right) * units;
        const h = Math.max(1, pane.height - insets.top - insets.bottom) * units;
        const fill = Math.max((right - left) / w, (bottom - top) / h);
        return Math.abs(fill - 1) <= 1e-6 || (home.scale === 25 && fill >= 1 - 1e-6);
      });
      expect(
        fillsOne,
        `${describeDrawing(drawn, pane)} at ${home.scale}% (${view.width}x${view.height}): the bounds should fill at least one axis of the pane or a control-clear region`
      ).toBe(true);
    });
  });

  it("a drawing that fits at 100% without hitting a control stays at 100%, on its nodes' middle when that shows it all", () => {
    MEASURED.forEach(({ drawn, pane, home }) => {
      const { left, right, top, bottom } = drawn.bounds;
      const { width, height } = shownAt(pane, 100);
      if (right - left > width || bottom - top > height) return;
      const center = {
        x: Math.min(Math.max(drawn.centre.x, right - width / 2), left + width / 2),
        y: Math.min(Math.max(drawn.centre.y, bottom - height / 2), top + height / 2),
      };
      if (isCovered(drawn.covered, pane, { center, scale: 100 })) return;
      const context = describeDrawing(drawn, pane);
      expect(
        home.scale,
        `${context}: the bounds fit at 100% clear of the controls, so the scale should be 100`
      ).toBe(100);
      expect(home.center.x, `${context}: centre x should be ${center.x}`).toBeCloseTo(center.x, 9);
      expect(home.center.y, `${context}: centre y should be ${center.y}`).toBeCloseTo(center.y, 9);
    });
  });
});
