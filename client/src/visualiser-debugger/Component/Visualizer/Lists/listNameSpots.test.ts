import { describe, expect, it } from 'vitest';
import type { DrawnLists } from './drawLists';
import { arrowBack, type Curve, joiningArrow, type Spot, straightArrow } from './listArrows';
import { listNameSpots } from './listNameSpots';

// Pointer name placement for debugger lists (docs/structs-compiler.md,
// section 18): names stack under their node's pointer marker at y + 74 (step
// 20), shift right clear of arrows arriving from below (clearance 7), shift
// left clear of tall passing arrows on the right, and drop down by 20 when
// pinched between fences, colliding with a neighbour's name (gap 6), or
// overlapping a lower row's node circle, straight arrow, or pointer marker.

const node = (key: string, x: number, y: number) => ({ key, label: key, x, y });

const pointAt = (curve: Curve, t: number): Spot => {
  const u = 1 - t;
  const [p0, p1, p2, p3] = curve;
  return {
    x: u ** 3 * p0.x + 3 * u ** 2 * t * p1.x + 3 * u * t ** 2 * p2.x + t ** 3 * p3.x,
    y: u ** 3 * p0.y + 3 * u ** 2 * t * p1.y + 3 * u * t ** 2 * p2.y + t ** 3 * p3.y,
  };
};

const samplesInBand = (curve: Curve, top: number, bottom: number, steps = 200): Spot[] => {
  const out: Spot[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const p = pointAt(curve, i / steps);
    if (p.y >= top && p.y <= bottom) out.push(p);
  }
  return out;
};

const spotsWith = (lists: DrawnLists, widths: Record<string, number>) =>
  Object.fromEntries(listNameSpots(lists, (name) => widths[name]));

describe('single and stacked names', () => {
  it('places a single name centred at node.y + 74', () => {
    const lists: DrawnLists = {
      nodes: [node('A', 100, 25)],
      arrows: [],
      names: [{ key: 'A', names: ['head'] }],
    };
    expect(
      spotsWith(lists, { head: 40 }),
      'single node A@(100, 25) with name head (width 40): centred at x=100, baseline at 25 + 74 = 99'
    ).toEqual({ head: { x: 100, y: 99 } });
  });

  it('stacks multiple names in order with step 20 and no commas', () => {
    const lists: DrawnLists = {
      nodes: [node('A', 100, 25)],
      arrows: [],
      names: [{ key: 'A', names: ['head', 'curr', 'prev'] }],
    };
    const result = listNameSpots(lists, () => 36);
    expect(
      [...result.entries()],
      'node A@(100, 25) with three names [head, curr, prev]: exact variable names (no commas) at baselines 99, 119, 139'
    ).toEqual([
      ['head', { x: 100, y: 99 }],
      ['curr', { x: 100, y: 119 }],
      ['prev', { x: 100, y: 139 }],
    ]);
  });
});

describe('clearance from arrows from below', () => {
  it('shifts a wide name right clear of a joining arrow arriving from below (clearance 7)', () => {
    const from = { x: 100, y: 207 };
    const to = { x: 202, y: 25 };
    const arrow = joiningArrow(from, to, 1, 1);
    const lists: DrawnLists = {
      nodes: [node('A', from.x, from.y), node('B', to.x, to.y)],
      arrows: [{ from: 'A', to: 'B', curve: arrow }],
      names: [{ key: 'B', names: ['veryLongHead'] }],
    };
    const width = 120;
    const spot = spotsWith(lists, { veryLongHead: width }).veryLongHead;
    const bandSamples = samplesInBand(arrow, 99 - 14, 99 + 4).filter((p) => p.x <= to.x);
    const maxSampleX = Math.max(...bandSamples.map((p) => p.x));
    const leftEdge = spot.x - width / 2;

    expect(
      { y: spot.y, shiftedRight: spot.x > to.x, clearance: leftEdge - maxSampleX >= 6.5 },
      `joining arrow from (100, 207) to B@(202, 25) reaches x=${maxSampleX.toFixed(2)} in text band [85, 103]; wide name (120) on B placed at ${JSON.stringify(spot)} (leftEdge=${leftEdge.toFixed(2)}, expected >= ${(maxSampleX + 7).toFixed(2)})`
    ).toEqual({ y: 99, shiftedRight: true, clearance: true });
  });

  it('leaves a narrow name centred when it already clears an arrow arriving from below', () => {
    const from = { x: 100, y: 207 };
    const to = { x: 202, y: 25 };
    const lists: DrawnLists = {
      nodes: [node('A', from.x, from.y), node('B', to.x, to.y)],
      arrows: [{ from: 'A', to: 'B', curve: joiningArrow(from, to, 1, 1) }],
      names: [{ key: 'B', names: ['p'] }],
    };
    expect(
      spotsWith(lists, { p: 12 }).p,
      'narrow name p (width 12) on B@(202, 25): left edge 196 already clears the joining arrow, so it stays centred at (202, 99)'
    ).toEqual({ x: 202, y: 99 });
  });

  it('shifts a wide name left clear of a tall passing arrow on the right', () => {
    // Arrow from row 3 (100, 389) up to (202, 25) passes to the right of A@(100, 25).
    const passing = joiningArrow({ x: 100, y: 389 }, { x: 202, y: 25 }, 1, 1);
    const lists: DrawnLists = {
      nodes: [node('A', 100, 25), node('B', 202, 25), node('C', 100, 389)],
      arrows: [{ from: 'C', to: 'B', curve: passing }],
      names: [{ key: 'A', names: ['wideLeftPointer'] }],
    };
    const width = 140;
    const spot = spotsWith(lists, { wideLeftPointer: width }).wideLeftPointer;
    const rightSamples = samplesInBand(passing, 99 - 14, 99 + 4).filter((p) => p.x > 100);
    const minSampleX = Math.min(...rightSamples.map((p) => p.x));
    const rightEdge = spot.x + width / 2;

    expect(
      { y: spot.y, shiftedLeft: spot.x < 100, clearance: minSampleX - rightEdge >= 6.5 },
      `tall passing arrow from (100, 389) to (202, 25) passes at minX=${minSampleX.toFixed(2)} right of A@(100, 25); wide name (140) on A placed at ${JSON.stringify(spot)} (rightEdge=${rightEdge.toFixed(2)}, expected <= ${(minSampleX - 7).toFixed(2)})`
    ).toEqual({ y: 99, shiftedLeft: true, clearance: true });
  });

  it('drops down by 20 when pinched between left and right arrow fences', () => {
    // Left fence: joining arrow (100, 207) -> (202, 25) (~x=162 at y=99).
    // Right fence: joining arrow (202, 207) -> (304, 25) (~x=264 at y=99).
    // Corridor between fences is ~88px wide, narrower than name width 120.
    const leftArrow = joiningArrow({ x: 100, y: 207 }, { x: 202, y: 25 }, 1, 1);
    const rightArrow = joiningArrow({ x: 202, y: 207 }, { x: 304, y: 25 }, 1, 1);
    const lists: DrawnLists = {
      nodes: [node('A', 100, 207), node('B', 202, 25), node('C', 202, 207), node('D', 304, 25)],
      arrows: [
        { from: 'A', to: 'B', curve: leftArrow },
        { from: 'C', to: 'D', curve: rightArrow },
      ],
      names: [{ key: 'B', names: ['pinchedWideName'] }],
    };
    const width = 120;
    const spot = spotsWith(lists, { pinchedWideName: width }).pinchedWideName;
    const hitsLeft = samplesInBand(leftArrow, spot.y - 14, spot.y + 4).some(
      (p) => p.x >= spot.x - width / 2 - 6.5 && p.x <= spot.x + width / 2 + 6.5
    );
    const hitsRight = samplesInBand(rightArrow, spot.y - 14, spot.y + 4).some(
      (p) => p.x >= spot.x - width / 2 - 6.5 && p.x <= spot.x + width / 2 + 6.5
    );

    expect(
      {
        dropped: spot.y > 99,
        stepOf20: (spot.y - 99) % 20 === 0,
        hitsLeft,
        hitsRight,
      },
      `name width ${width} on B@(202, 25) pinched between left and right joining arrows: placed at ${JSON.stringify(spot)}, must drop in steps of 20 until clear of both arrows`
    ).toEqual({ dropped: true, stepOf20: true, hitsLeft: false, hitsRight: false });
  });
});

describe('clearance from neighbouring names and lower-row shapes', () => {
  it('drops the second neighbour’s name down by 20 when closer than gap 6, and leaves fitting neighbours side by side', () => {
    const lists: DrawnLists = {
      nodes: [node('A', 100, 25), node('B', 202, 25)],
      arrows: [{ from: 'A', to: 'B', curve: straightArrow({ x: 100, y: 25 }, { x: 202, y: 25 }) }],
      names: [
        { key: 'A', names: ['firstLong'] },
        { key: 'B', names: ['secondLong'] },
      ],
    };
    expect(
      spotsWith(lists, { firstLong: 100, secondLong: 100 }),
      'A@(100, 25) and B@(202, 25) both width 100: gap is 102 - 100 = 2 < 6, so secondLong drops to y=119'
    ).toEqual({
      firstLong: { x: 100, y: 99 },
      secondLong: { x: 202, y: 119 },
    });

    expect(
      spotsWith(lists, { firstLong: 90, secondLong: 90 }),
      'A@(100, 25) and B@(202, 25) both width 90: gap is 102 - 90 = 12 >= 6, so both stay at y=99'
    ).toEqual({
      firstLong: { x: 100, y: 99 },
      secondLong: { x: 202, y: 99 },
    });
  });

  it('drops a whole stack together below a colliding neighbour’s stack', () => {
    const lists: DrawnLists = {
      nodes: [node('A', 100, 25), node('B', 202, 25)],
      arrows: [],
      names: [
        { key: 'A', names: ['aWide', 'aShort'] },
        { key: 'B', names: ['bShort', 'bWide'] },
      ],
    };
    const spots = spotsWith(lists, { aWide: 110, aShort: 20, bShort: 20, bWide: 110 });
    expect(
      [spots.aWide.y, spots.aShort.y, spots.bShort.y, spots.bWide.y],
      'stacked neighbours: B’s stack stays spaced by 20 and drops together so no name overlaps A’s'
    ).toEqual([99, 119, 99, 119]);

    const collidingBoth = spotsWith(lists, { aWide: 110, aShort: 110, bShort: 110, bWide: 110 });
    expect(
      [
        collidingBoth.aWide.y,
        collidingBoth.aShort.y,
        collidingBoth.bShort.y,
        collidingBoth.bWide.y,
      ],
      'when all four names are 110 wide, B’s whole stack drops two lines to 139 and 159'
    ).toEqual([99, 119, 139, 159]);
  });

  it('drops a name past a lower row’s node circle', () => {
    // Lower node C@(202, 135) has circle y in [109, 161], x in [176, 228].
    // B's colliding name would drop from y=99 to y=119 (band [105, 123]), hitting C's circle.
    const lists: DrawnLists = {
      nodes: [node('A', 100, 25), node('B', 202, 25), node('C', 202, 135)],
      arrows: [],
      names: [
        { key: 'A', names: ['firstWide'] },
        { key: 'B', names: ['secondWide'] },
      ],
    };
    const spot = spotsWith(lists, { firstWide: 100, secondWide: 100 }).secondWide;
    expect(
      {
        stepOf20: (spot.y - 99) % 20 === 0,
        clearsCircle: spot.y - 14 > 135 + 26,
      },
      `secondWide on B@(202, 25) drops past lower node circle C@(202, 135) (bottom 161): placed at ${JSON.stringify(spot)} (band top=${spot.y - 14})`
    ).toEqual({ stepOf20: true, clearsCircle: true });
  });

  it('drops a name past a lower row’s horizontal straight arrow', () => {
    // Lower straight arrow from (100, 118) to (202, 118) spans x in [126, 168.5] at y=118.
    // Name on B@(150, 25) colliding with A@(50, 25) would drop to y=119 (band [105, 123]), hitting y=118.
    const lists: DrawnLists = {
      nodes: [node('A', 50, 25), node('B', 150, 25), node('L1', 100, 118), node('L2', 202, 118)],
      arrows: [
        { from: 'L1', to: 'L2', curve: straightArrow({ x: 100, y: 118 }, { x: 202, y: 118 }) },
      ],
      names: [
        { key: 'A', names: ['wideA'] },
        { key: 'B', names: ['wideB'] },
      ],
    };
    const spot = spotsWith(lists, { wideA: 100, wideB: 100 }).wideB;
    expect(
      {
        stepOf20: (spot.y - 99) % 20 === 0,
        clearsArrow: spot.y - 14 > 118,
      },
      `wideB on B@(150, 25) drops past lower straight arrow at y=118: placed at ${JSON.stringify(spot)} (band top=${spot.y - 14})`
    ).toEqual({ stepOf20: true, clearsArrow: true });
  });

  it('drops a name past a lower row’s pointer marker box without needing a circle overlap', () => {
    // C@(202, 55): circle y in [29, 81], pointer marker box [195, 209] x [81, 108].
    // B@(160, 25) with width 90 (x in [115, 205]) at y=99 has band [85, 103]:
    // clears C's circle (85 > 81) but overlaps C's pointer marker box [195, 209] x [81, 108].
    const baseNodes = [node('B', 160, 25), node('C', 202, 55)];
    const withoutLowerMarker: DrawnLists = {
      nodes: baseNodes,
      arrows: [],
      names: [{ key: 'B', names: ['upperWide'] }],
    };
    const withLowerMarker: DrawnLists = {
      nodes: baseNodes,
      arrows: [],
      names: [
        { key: 'B', names: ['upperWide'] },
        { key: 'C', names: ['c'] },
      ],
    };
    const widths = { upperWide: 90, c: 10 };
    const withoutSpot = spotsWith(withoutLowerMarker, widths).upperWide;
    const withSpot = spotsWith(withLowerMarker, widths).upperWide;

    expect(
      withoutSpot,
      'precondition: when C@(202, 55) has no pointer marker, upperWide stays at (160, 99) because band [85, 103] clears C’s circle [29, 81]'
    ).toEqual({ x: 160, y: 99 });
    expect(
      {
        stepOf20: (withSpot.y - 99) % 20 === 0,
        clearsMarker: withSpot.y - 14 > 55 + 53,
      },
      `when C@(202, 55) has a pointer marker ([195, 209] x [81, 108]), upperWide placed at ${JSON.stringify(withSpot)} must drop below y=108 (band top=${withSpot.y - 14})`
    ).toEqual({ stepOf20: true, clearsMarker: true });
  });

  it('drops a name past a circular list’s overhead arrow back instead of landing on it', () => {
    // Upper row at y=25: A@(100, 25) and B@(150, 25) with wide names force B's name to drop.
    // Lower circular list at y=207: C@(100, 207) -> D@(202, 207) with arrowBack peaking near y = 207 - 70 = 137.
    const back = arrowBack({ x: 202, y: 207 }, { x: 100, y: 207 }, 1);
    const lists: DrawnLists = {
      nodes: [node('A', 100, 25), node('B', 150, 25), node('C', 100, 207), node('D', 202, 207)],
      arrows: [
        { from: 'C', to: 'D', curve: straightArrow({ x: 100, y: 207 }, { x: 202, y: 207 }) },
        { from: 'D', to: 'C', curve: back },
      ],
      names: [
        { key: 'A', names: ['wideA1', 'wideA2'] },
        { key: 'B', names: ['wideB'] },
      ],
    };
    const spot = spotsWith(lists, { wideA1: 100, wideA2: 100, wideB: 80 }).wideB;
    // Cubic midpoint of back at t=0.5 has y = (1/8)*p0.y + (3/8)*p1.y + (3/8)*p2.y + (1/8)*p3.y ≈ 132.
    const peakY = 0.125 * back[0].y + 0.375 * back[1].y + 0.375 * back[2].y + 0.125 * back[3].y;
    const bandTop = spot.y - 14;
    const bandBottom = spot.y + 4;
    const touchesArc = bandTop < peakY + 7 && bandBottom > peakY - 7;
    expect(
      { stepOf20: (spot.y - 99) % 20 === 0, touchesArc },
      `wideB dropped from B@(150, 25) above circular arrowBack peaking at y=${peakY.toFixed(1)}: placed at ${JSON.stringify(spot)} (band [${bandTop}, ${bandBottom}]) must not touch the arc`
    ).toEqual({ stepOf20: true, touchesArc: false });
  });
});
