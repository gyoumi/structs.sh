// viewHome.ts: the view the page locks to (B50), Bombadil's own copy of the
// client's drawnArea.ts + homeView.ts rule. Nodes take ±54 canvas units, names
// take ±(12 * length) across and -28..+10 around their baseline, list arrow
// curves take ±14 around 97 cubic samples, and the union gets 6 margin on each
// side. The centre starts at the middle of the nodes' bounding box and moves
// only as far as needed to keep the whole bounds in view, at 25..100%.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, expectCall, load, show } from './configTestKit.mjs';

const { homeOf, observeHome, REST_MS } = await load('./viewHome.ts');

const box = (x, y, width, height) => ({ x, y, width, height });
const pt = (x, y) => ({ x, y });
const name = (text, x, y) => ({ name: text, x, y });
const area = (nodes, names = [], curves = []) => ({ nodes, names, curves });
const row = (count, y = 0, from = 0) => Array.from({ length: count }, (_, i) => pt(from + 204 * i, y));
const column = (count, x = 0, from = 0) => Array.from({ length: count }, (_, i) => pt(x, from + 204 * i));

const DESKTOP = { width: 489, height: 350 };
const PHONE = { width: 364, height: 638 };
const LARGE = { width: 799, height: 600 };
const DESKTOP_WIDE = (489 * 1000) / 350;
const PHONE_HIGH = (638 * 1000) / 364;

function home(pane, x, y, scale = 100) {
  const width = (2 * Math.max(pane.width, 500) * 100) / scale;
  const height = (2 * Math.max(pane.height, 500) * 100) / scale;
  return { box: box(x - width / 2, y - height / 2, width, height), scale };
}

const close = (a, b) => typeof a === 'number' && Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
const sameHome = (a, b) =>
  a !== null && typeof a === 'object' && close(a.scale, b.scale) && ['x', 'y', 'width', 'height'].every((k) => close(a.box?.[k], b.box[k]));

function expectHome(input, pane, expected, why) {
  const actual = homeOf(deepFreeze(structuredClone(input)), deepFreeze({ ...pane }));
  assert.ok(sameHome(actual, expected), `homeOf(${show(input)}, ${show(pane)}) should be ${show(expected)} because ${why}; got ${show(actual)}`);
  return actual;
}

describe('homeOf: centres on the middle of the nodes bounding box at 100%', () => {
  it('uses bounding-box middle rather than arithmetic mean', () => {
    const start = expectHome(
      area([pt(200, 100), pt(400, 100), pt(400, 550)], [name('list', 200, 248)]),
      DESKTOP,
      home(DESKTOP, 300, 325),
      'nodes span x 200..400 (middle 300) and y 100..550 (middle 325), and bounds fit in 1397.14 x 1000',
    );
    assert.equal(start.scale, 100, `a drawing that fits should be at exactly 100%; got ${show(start.scale)}`);
    for (const pane of [DESKTOP, PHONE, LARGE]) {
      expectHome(area([pt(0, 0)]), pane, home(pane, 0, 0), 'one node is its own middle');
    }
  });
});

describe('homeOf: exact fitting and zoom-out', () => {
  it('zooms out when nodes exceed pane width or height', () => {
    // Nodes at 0 and 1277: bounds -60..1337 = 1397 wide <= 1397.14, fits at 100%.
    expectHome(area([pt(0, 0), pt(1277, 0)]), DESKTOP, home(DESKTOP, 638.5, 0), 'bounds -60..1337 (1397 wide) fit desktop 1397.14');
    // Nodes at 0 and 1278: bounds -60..1338 = 1398 wide > 1397.14, zooms out.
    expectHome(area([pt(0, 0), pt(1278, 0)]), DESKTOP, home(DESKTOP, 639, 0, (100 * DESKTOP_WIDE) / 1398), 'bounds 1398 wide zoom out');
    // Nodes at y 0 and 880: bounds -60..940 = 1000 high, fits at 100%.
    expectHome(area([pt(0, 0), pt(0, 880)]), DESKTOP, home(DESKTOP, 0, 440), 'bounds -60..940 (1000 high) fit desktop 1000');
    // Nodes at y 0 and 881: bounds 1001 high, zooms out.
    expectHome(area([pt(0, 0), pt(0, 881)]), DESKTOP, home(DESKTOP, 0, 440.5, 100000 / 1001), 'bounds 1001 high zoom out');
  });

  it('includes pointer names in bounds and shifts or zooms to keep them in view', () => {
    // 30-letter name at x=1000: extends to 1000 + 360 + 6 = 1366; left is -60 => width 1426.
    expectHome(
      area([pt(0, 0), pt(1000, 0)], [name('x'.repeat(30), 1000, 148)]),
      DESKTOP,
      home(DESKTOP, 653, 0, (100 * DESKTOP_WIDE) / 1426),
      'long pointer name widens bounds to -60..1366 (1426 wide)',
    );
    // Low name at y=550: bottom = 550 + 10 + 6 = 566, top = -60, height = 626 fits in 1000, shifts y to keep 566 inside [y-500, y+500].
    expectHome(
      area([pt(0, 0)], [name('p', 0, 550)]),
      DESKTOP,
      home(DESKTOP, 0, 66),
      'name bottom 566 pushes centre down from 0 to 66',
    );
  });

  it('includes curved list arrows in bounds', () => {
    // Circular arrow arcing above y = -300: p0=(200,-37), p1=(100,-500), p2=(100,-500), p3=(0,-47).
    // At t=0.5, y = 0.125*(-37) + 0.375*(-500) + 0.375*(-500) + 0.125*(-47) = -385.5; with ARROW_ROOM 14 and MARGIN 6 -> top <= -405.5.
    const highArc = [pt(200, -37), pt(100, -500), pt(100, -500), pt(0, -47)];
    const tall = area([pt(0, 0), pt(200, 0), pt(0, 700)], [], [highArc]);
    const res = homeOf(deepFreeze(tall), deepFreeze(DESKTOP));
    assert.ok(res.scale < 100, `a high circular arc above y=0 plus a node at y=700 should zoom out below 100%; got ${res.scale}`);
    assert.ok(res.box.y <= -405.5 + 1, `viewBox top ${res.box.y} should include the arc's top`);
  });

  it('clamps to 25% and handles empty nodes or zero-area panes', () => {
    expectHome(area([...row(30), ...column(29, 0, 204)]), DESKTOP, home(DESKTOP, 2958, 2958, 25), 'huge drawing floors at 25%');
    for (const pane of [DESKTOP, PHONE, { width: 0, height: 0 }, { width: 0, height: 350 }, { width: 489, height: 0 }]) {
      expectHome(area([]), pane, home(pane, 0, 0), 'empty drawing centres at (0, 0) at 100%');
    }
    for (const pane of [{ width: 0, height: 0 }, { width: 0, height: 350 }, { width: 489, height: 0 }]) {
      expectHome(area([pt(0, 0), pt(200, 100)]), pane, home(pane, 100, 50), 'zero-area pane keeps middle at 100%');
    }
    expectHome(area(column(9)), PHONE, home(PHONE, 0, 816, 100), '9 nodes span 1632 + 120 = 1752 <= phone 1752.75 at 100%');
    expectHome(area(column(10)), PHONE, home(PHONE, 0, 918, (100 * PHONE_HIGH) / 1956), '10 nodes span 1836 + 120 = 1956 > phone 1752.75');
  });
});

describe('homeOf: 300 random drawings and panes', () => {
  const random = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  it('the scale is 25..100; above 25% every room is in the box; below 100% one axis of the pane or a clear region is full', () => {
    const next = random(50);
    const int = (from, to) => from + Math.floor(next() * (to - from + 1));
    const insetsList = [
      { right: 0, top: 0, bottom: 0 },
      { right: 60, top: 0, bottom: 0 },
      { right: 0, top: 50, bottom: 40 },
    ];
    let zoomedOut = 0;
    for (let i = 0; i < 300; i += 1) {
      const pane = { width: int(80, 2200), height: int(80, 2200) };
      const spread = [300, 1500, 6000][int(0, 2)];
      const nodes = Array.from({ length: int(1, 25) }, () => pt(int(-spread, spread), int(-spread, spread)));
      const names = nodes.flatMap((n) => (next() < 0.4 ? [name('n'.repeat(int(1, 25)), n.x, n.y + 148)] : []));
      const input = area(nodes, names);
      const { box: shown, scale } = homeOf(deepFreeze(structuredClone(input)), deepFreeze({ ...pane }));
      const context = `random #${i} in ${pane.width}x${pane.height} gave ${show(shown)} at ${scale}%`;
      assert.ok(scale >= 25 && scale <= 100, `${context}: scale should be 25..100`);
      const units = Math.max(shown.width / pane.width, shown.height / pane.height);
      const seen = {
        left: shown.x + shown.width / 2 - (pane.width * units) / 2,
        top: shown.y + shown.height / 2 - (pane.height * units) / 2,
        width: pane.width * units,
        height: pane.height * units,
      };
      const slack = 1e-6 * Math.max(seen.width, seen.height);
      const boxes = [
        ...nodes.map((n) => ({ left: n.x - 54, right: n.x + 54, top: n.y - 54, bottom: n.y + 54 })),
        ...names.map((nm) => ({ left: nm.x - nm.name.length * 12, right: nm.x + nm.name.length * 12, top: nm.y - 28, bottom: nm.y + 10 })),
      ];
      const left = Math.min(...boxes.map((b) => b.left)) - 6;
      const right = Math.max(...boxes.map((b) => b.right)) + 6;
      const top = Math.min(...boxes.map((b) => b.top)) - 6;
      const bottom = Math.max(...boxes.map((b) => b.bottom)) + 6;
      if (scale > 25) {
        assert.ok(
          left >= seen.left - slack && right <= seen.left + seen.width + slack && top >= seen.top - slack && bottom <= seen.top + seen.height + slack,
          `${context}: bounds [${left},${top},${right},${bottom}] should fit inside ${show(seen)}`,
        );
      }
      if (scale < 100) {
        zoomedOut += 1;
        const width = right - left;
        const height = bottom - top;
        const fillsOne = insetsList.some((insets) => {
          const w = Math.max(1, pane.width - insets.right) * units;
          const h = Math.max(1, pane.height - insets.top - insets.bottom) * units;
          const fill = Math.max(width / w, height / h);
          return Math.abs(fill - 1) <= 1e-6 || (scale === 25 && fill >= 1 - 1e-6);
        });
        assert.ok(fillsOne, `${context}: below 100% the ${width}x${height} bounds should fill one axis of ${show(seen)} or a control-clear region`);
      }
    }
    assert.ok(zoomedOut > 30 && zoomedOut < 270, `sweep should mix fitting and zooming; ${zoomedOut} of 300 zoomed out`);
  });

  it('keeps a top-right node and a bottom-right name clear of the controls, and handles boundary cases', () => {
    const edgesOf = (shown, pane) => {
      const units = Math.max(shown.width / pane.width, shown.height / pane.height);
      const right = shown.x + shown.width / 2 + (pane.width * units) / 2;
      const top = shown.y + shown.height / 2 - (pane.height * units) / 2;
      const bottom = shown.y + shown.height / 2 + (pane.height * units) / 2;
      return { units, right, top, bottom };
    };
    const topRight = area(
      [...row(7, 0, 0), pt(204, 350), pt(204, 700)],
      [name('list', 0, 148), name('other', 204, 498), name('solo', 204, 848), name('extra', 204, 888)],
    );
    const topHome = homeOf(topRight, DESKTOP);
    const t = edgesOf(topHome.box, DESKTOP);
    assert.ok(1224 + 54 <= t.right - 50 * t.units + 1e-6 * t.units || 0 - 54 >= t.top + 50 * t.units - 1e-6 * t.units,
      `homeOf(top-right node in 489x350) gave ${show(topHome)}: node (1224, 0) should clear the lock button`);

    const bottomRight = area([pt(0, 0), pt(0, 300), pt(860, 740)], [name('bottomRightPtr', 860, 888)]);
    const bottomHome = homeOf(bottomRight, DESKTOP);
    const b = edgesOf(bottomHome.box, DESKTOP);
    assert.equal(bottomHome.scale, 100, `bottom-right name in 489x350 should fit left of controls at 100%; got ${show(bottomHome)}`);
    assert.ok(860 + 168 <= b.right - 60 * b.units + 1e-6 * b.units || 888 + 10 <= b.bottom - 40 * b.units + 1e-6 * b.units,
      `homeOf(bottom-right name in 489x350) gave ${show(bottomHome)}: bottomRightPtr should clear the percent label`);

    const separate = homeOf(area([pt(0, 0), pt(1000, 0), pt(0, 900)], [name('bottomRightPtr', 1000, 148)]), { width: 640, height: 550 });
    assert.equal(separate.scale, 100, `wide name below top-right node in 640x550 should stay at 100%; got ${show(separate)}`);

    const exactPane = { width: 600, height: 550 };
    const exactHome = homeOf(area([pt(0, 0), pt(4200, 0), pt(0, 4280)]), exactPane);
    const e = edgesOf(exactHome.box, exactPane);
    assert.equal(exactHome.scale, 25, `exact 25% fit in 600x550 should be 25%; got ${show(exactHome)}`);
    assert.ok(4200 + 54 <= e.right - 50 * e.units + 1e-6 * e.units || 0 - 54 >= e.top + 50 * e.units - 1e-6 * e.units,
      `exact 25% fit in 600x550 gave ${show(exactHome)}: node (4200, 0) should clear the lock button`);
  });
});

describe('observeHome', () => {
  const moving = { status: 'moving' };
  const measuring = (shown, since) => ({ status: 'measuring', home: shown, since });
  const stable = (shown, since) => ({ status: 'stable', home: shown, since });
  const sample = (state, shown, now, expected, why) => expectCall('observeHome', observeHome, [state, shown, now], expected, why);
  const START = home(DESKTOP, 300, 325);
  const MIDDLE = home(DESKTOP, 330, 325);
  const ZOOMED = { box: START.box, scale: 78.5 };

  it('REST_MS is 300', () => assert.equal(REST_MS, 300, `REST_MS should be 300ms; got ${show(REST_MS)}`));
  it('requires 300ms at the same box and scale', () => {
    const first = sample(moving, MIDDLE, 100, measuring(MIDDLE, 100), 'a valid drawing can still be in motion');
    const changed = sample(first, START, 399, measuring(START, 399), 'a new box restarts the interval');
    const waiting = sample(changed, structuredClone(START), 698, measuring(START, 399), '299ms is not enough');
    const settled = sample(waiting, structuredClone(START), 699, stable(START, 399), '300ms settles');
    sample(settled, structuredClone(START), 800, stable(START, 399), 'stays stable');
    sample(settled, MIDDLE, 900, measuring(MIDDLE, 900), 'moves again');
  });
  it('scale change or null restarts', () => {
    sample(measuring(START, 100), ZOOMED, 350, measuring(ZOOMED, 350), 'scale change restarts');
    sample(stable(START, 100), ZOOMED, 900, measuring(ZOOMED, 900), 'stable zoom change restarts');
    for (const state of [moving, measuring(START, 100), stable(START, 100)]) sample(state, null, 500, moving, 'null clears');
  });
});
