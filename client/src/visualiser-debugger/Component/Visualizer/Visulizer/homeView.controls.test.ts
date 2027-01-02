import { describe, expect, it } from 'vitest';
import type { Bounds, DrawnArea } from './drawnArea';
import { homeView } from './homeView';
import type { Size, View } from './viewState';

const DESKTOP = Object.freeze({ width: 489, height: 350 });
const PHONE = Object.freeze({ width: 364, height: 638 });
const LOCK_BUTTON = { width: 50, height: 50 };
const PERCENT_LABEL = { width: 60, height: 40 };

type NodeSpec = { x: number; y: number; names: readonly string[] };

const node = (x: number, y: number, ...names: string[]): NodeSpec => ({ x, y, names });
const row = (count: number, y = 0, from = 0): NodeSpec[] =>
  Array.from({ length: count }, (_, i) => node(from + 204 * i, y));

const boundsOf = (parts: readonly Bounds[]): Bounds =>
  parts.reduce((whole, part) => ({
    left: Math.min(whole.left, part.left),
    right: Math.max(whole.right, part.right),
    top: Math.min(whole.top, part.top),
    bottom: Math.max(whole.bottom, part.bottom),
  }));

/** Builds a DrawnArea matching drawnArea.ts constants (LIST_SCALE = 2). */
function areaOf(nodes: readonly NodeSpec[], extraBounds: readonly Bounds[] = []): DrawnArea {
  const nodeBoxes = nodes.map(
    ({ x, y }): Bounds => ({ left: x - 54, right: x + 54, top: y - 54, bottom: y + 54 })
  );
  const nameBoxes = nodes.flatMap(({ x, y, names }) =>
    names.map((name, i): Bounds => {
      const half = name.length * 12;
      const baseline = y + 148 + 40 * i;
      return { left: x - half, right: x + half, top: baseline - 28, bottom: baseline + 10 };
    })
  );
  const ofNodes = boundsOf(nodeBoxes);
  const covered = [...nodeBoxes, ...nameBoxes];
  const whole = boundsOf([...covered, ...extraBounds]);
  return {
    centre: { x: (ofNodes.left + ofNodes.right) / 2, y: (ofNodes.top + ofNodes.bottom) / 2 },
    bounds: {
      left: whole.left - 6,
      right: whole.right + 6,
      top: whole.top - 6,
      bottom: whole.bottom + 6,
    },
    covered,
  };
}

function unitsPerPx(pane: Size, scale: number): number {
  const width = (2 * Math.max(pane.width, 500) * 100) / scale;
  const height = (2 * Math.max(pane.height, 500) * 100) / scale;
  return Math.max(width / pane.width, height / pane.height);
}

function isCovered(area: DrawnArea, pane: Size, view: View): boolean {
  const units = unitsPerPx(pane, view.scale);
  const slack = 1e-6 * units;
  const right = view.center.x + (pane.width * units) / 2;
  const top = view.center.y - (pane.height * units) / 2;
  const bottom = view.center.y + (pane.height * units) / 2;
  return area.covered.some((box) => {
    const underLock =
      box.right > right - LOCK_BUTTON.width * units + slack &&
      box.top < top + LOCK_BUTTON.height * units - slack;
    const underLabel =
      box.right > right - PERCENT_LABEL.width * units + slack &&
      box.bottom > bottom - PERCENT_LABEL.height * units + slack;
    return underLock || underLabel;
  });
}

describe('homeView: staying clear of the lock button and percent label', () => {
  it('shifts a top-right node left of the lock button while staying at 100% when it still fits', () => {
    // Bounds -60..1110 (1170 <= 1225.7 left of controls) x -60..910 (970 <= 1000).
    // Default 100% places (1050, 0) under the lock button; shifting left clears it at 100%.
    const drawn = areaOf([node(0, 0), node(0, 850), node(1050, 0)]);
    const home = homeView(drawn, DESKTOP);

    expect(
      isCovered(drawn, DESKTOP, home),
      `skewed 3-node drawing in 489x350 at ${JSON.stringify(home)}: no node or name should sit under a control`
    ).toBe(false);
    expect(home.scale, 'skewed 3-node drawing in 489x350: fits left of controls at 100%').toBe(100);
  });

  it('zooms out minimally when a 7-node top row needs room left of the lock button', () => {
    const drawn = areaOf([
      node(0, 0, 'list'),
      ...row(6, 0, 204),
      node(204, 350, 'other'),
      node(204, 700, 'solo', 'extra'),
    ]);
    const home = homeView(drawn, DESKTOP);
    const width = drawn.bounds.right - drawn.bounds.left;
    const expectedScale = (100 * (((489 - 60) * 1000) / 350)) / width;

    expect(
      isCovered(drawn, DESKTOP, home),
      `7-node top row + 2 lower nodes in 489x350 at ${JSON.stringify(home)}: no node or name should sit under a control`
    ).toBe(false);
    expect(
      home.scale,
      `7-node top row + 2 lower nodes in 489x350: left-of-controls fit should be ${expectedScale.toFixed(2)}%`
    ).toBeCloseTo(expectedScale, 6);
  });

  it('moves a bottom-right node name clear of the percent label, even on a float-exact boundary', () => {
    const drawn = areaOf([node(0, 0), node(0, 300), node(860, 740, 'bottomRightPtr')]);
    const home = homeView(drawn, DESKTOP);

    expect(
      isCovered(drawn, DESKTOP, home),
      `(0,0), (0,300), (860,740)[bottomRightPtr] in 489x350 at ${JSON.stringify(home)}: name should clear the percent label`
    ).toBe(false);
    expect(
      home.scale,
      '(0,0), (0,300), (860,740)[bottomRightPtr] in 489x350: fits left of controls at 100%'
    ).toBe(100);
  });

  it('tests circles and names separately so a wide name below a top node does not trigger lock-button avoidance', () => {
    // In 640x550, lock spans x > 1100, y < -40; the circle ends at x = 1054
    // (left of lock) and its wide name starts at y = 120 (below lock).
    const pane = { width: 640, height: 550 };
    const drawn = areaOf([node(0, 0), node(1000, 0, 'bottomRightPtr'), node(0, 900)]);
    const home = homeView(drawn, pane);

    expect(
      isCovered(drawn, pane, home),
      '640x550 with wide name below top-right node: neither circle nor name touches a control'
    ).toBe(false);
    expect(
      home.scale,
      '640x550 with wide name below top-right node: should stay at 100% instead of combining name width with circle top'
    ).toBe(100);
  });

  it('picks whichever clear region (between controls vs left of controls) zooms out less when the default view collides', () => {
    const corners = areaOf([node(0, 0), node(880, 0), node(0, 1650), node(880, 1650)]);
    const home = homeView(corners, PHONE);
    const height = corners.bounds.bottom - corners.bounds.top;
    const betweenScale = (100 * (((638 - 90) * 1000) / 364)) / height;

    expect(
      isCovered(corners, PHONE, home),
      `four corners in 364x638 phone at ${JSON.stringify(home)}: should stay clear of both controls`
    ).toBe(false);
    expect(
      home.scale,
      `four corners in 364x638 phone: should choose between-controls (${betweenScale.toFixed(2)}%) over left-of-controls`
    ).toBeCloseTo(betweenScale, 6);
  });

  it('leaves the default view untouched when only extra bounds (not a circle or name) touch a control', () => {
    // An arrow arc extends right into the lock corner, while the nodes themselves stay clear.
    const drawn = areaOf(
      [node(0, 0), node(800, 0)],
      [{ left: 0, right: 1200, top: -450, bottom: 450 }]
    );
    const home = homeView(drawn, DESKTOP);
    const expectedX = 1206 - (489 * 1000) / 350 / 2;

    expect(home.scale, 'nodes clear of controls with arrow arc in corner: stays at 100%').toBe(100);
    expect(
      home.center.x,
      'nodes clear of controls with arrow arc in corner: keeps default centre x'
    ).toBeCloseTo(expectedX, 6);
    expect(
      home.center.y,
      'nodes clear of controls with arrow arc in corner: keeps default centre y'
    ).toBe(0);
  });

  it('accepts an exact 25% fit in a clear region, and falls back only when clearing drops below 25%', () => {
    // In 600x550, 25% shows 4800 x 4400; left-of-controls shows 4320 x 4400.
    // Nodes at (0,0), (4200,0), (0,4280) give bounds -60..4260 (4320) x -60..4340 (4400).
    const exactPane = { width: 600, height: 550 };
    const exactDrawn = areaOf([node(0, 0), node(4200, 0), node(0, 4280)]);
    const exactHome = homeView(exactDrawn, exactPane);
    expect(exactHome.scale, '600x550 exact 25% fit left of controls: should stay at 25%').toBe(25);
    expect(
      isCovered(exactDrawn, exactPane, exactHome),
      '600x550 exact 25% fit left of controls: top-right node should clear the lock button'
    ).toBe(false);

    // Too big for 25% even in the full pane: stays on default 25% view.
    const huge = areaOf([
      ...row(30, 0, 0),
      ...row(30, 3800, 0),
      node(5916, 0),
      node(5916, 3800, 'corner'),
    ]);
    const hugeHome = homeView(huge, DESKTOP);
    expect(hugeHome.scale, 'drawing too big even for 25%: scale stays at 25%').toBe(25);
    expect(
      hugeHome.center.x,
      'drawing too big even for 25%: centred on bounds middle x'
    ).toBeCloseTo((huge.bounds.left + huge.bounds.right) / 2, 6);
  });
});
