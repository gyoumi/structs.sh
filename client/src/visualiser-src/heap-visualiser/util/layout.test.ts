import { describe, expect, it } from 'vitest';
import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { HEAP_CAPACITY } from './heapState';
import {
  arrayCellCenter,
  arrayCellPos,
  arrayIndexLabelPos,
  arrayTopY,
  depthOf,
  moveLastBounds,
  moveLastTreePoint,
  parentIndex,
  stepBounds,
  stepFocus,
  treeEdgeCoords,
  treeNodeCenter,
} from './layout';

/**
 * util/layout.ts against docs/heap.md step 2b (the tree and array geometry and Stage framing) and
 * step 2c (the MoveLastToRoot path and its bounds).
 */

const show = (value: unknown) => JSON.stringify(value);
const INDICES = Array.from({ length: HEAP_CAPACITY }, (_, i) => i);
const COUNTS = Array.from({ length: HEAP_CAPACITY }, (_, i) => i + 1);

/** Spec numbers written out by hand, so a wrong constant can't hide in the expected values. */
const R = 26;
const PAD = 14;
const CELL = 38;
const PITCH = 42;
const LABEL_BOTTOM = 16 + 13 / 2;
const topY = (count: number) => 42 + Math.floor(Math.log2(count)) * 76 + R + 96;
const specCenter = (i: number) => {
  const depth = Math.floor(Math.log2(i + 1));
  const offset = i - (2 ** depth - 1);
  const step = 64 * 2 ** (3 - depth);
  return { x: 340 + (offset - (2 ** depth - 1) / 2) * step, y: 42 + depth * 76 };
};
const stripLeft = (count: number) => 340 - (count * CELL + (count - 1) * 4) / 2;

/** The PADDING-padded box around the tree circle and the array cell plus index label of each index. */
const specBox = (count: number, indices: readonly number[]): DrawingBounds => {
  const edges = indices.map((i) => {
    const c = specCenter(i);
    const cellX = stripLeft(count) + i * PITCH;
    return {
      left: Math.min(c.x - R, cellX),
      right: Math.max(c.x + R, cellX + CELL),
      top: c.y - R,
      bottom: topY(count) + CELL + LABEL_BOTTOM,
    };
  });
  const left = Math.min(...edges.map((e) => e.left)) - PAD;
  const top = Math.min(...edges.map((e) => e.top)) - PAD;
  const right = Math.max(...edges.map((e) => e.right)) + PAD;
  const bottom = Math.max(...edges.map((e) => e.bottom)) + PAD;
  return { x: left, y: top, width: right - left, height: bottom - top };
};

/** Rounded to 6 decimals, and -0 to 0, so float noise can't fail an exact comparison. */
const fix = (v: number) => Math.round(v * 1e6) / 1e6 + 0;
const fixPoint = (p: { x: number; y: number }) => ({ x: fix(p.x), y: fix(p.y) });
const fixBox = (b: DrawingBounds | null) =>
  b && { x: fix(b.x), y: fix(b.y), width: fix(b.width), height: fix(b.height) };

const encloses = (outer: DrawingBounds, inner: DrawingBounds) =>
  outer.x <= inner.x + 1e-9 &&
  outer.y <= inner.y + 1e-9 &&
  outer.x + outer.width >= inner.x + inner.width - 1e-9 &&
  outer.y + outer.height >= inner.y + inner.height - 1e-9;

describe('parentIndex and depthOf', () => {
  it('parentIndex(i) is floor((i - 1) / 2) for 1..14', () => {
    INDICES.slice(1).forEach((i) =>
      expect(parentIndex(i), `parentIndex(${i}) should be ${Math.floor((i - 1) / 2)}`).toBe(
        Math.floor((i - 1) / 2)
      )
    );
  });

  it('depthOf is 0 for the root, 1 for 1..2, 2 for 3..6 and 3 for 7..14', () => {
    const want = [0, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3];
    expect(INDICES.map(depthOf), 'depthOf(0..14) in order').toEqual(want);
  });
});

describe('treeNodeCenter', () => {
  it.each([
    { index: 0, x: 340, y: 42, what: 'root' },
    { index: 7, x: 116, y: 270, what: 'leftmost leaf' },
    { index: 14, x: 564, y: 270, what: 'rightmost leaf' },
  ])('hand check: treeNodeCenter($index) is ($x, $y), the $what', ({ index, x, y, what }) => {
    expect(fixPoint(treeNodeCenter(index)), `treeNodeCenter(${index}), the ${what}`).toEqual({
      x,
      y,
    });
  });

  it('matches the spec formula for every index 0..14, finite and positive', () => {
    INDICES.forEach((i) => {
      const c = treeNodeCenter(i);
      expect(fixPoint(c), `treeNodeCenter(${i}) vs the docs/heap.md formula`).toEqual(
        fixPoint(specCenter(i))
      );
      expect(
        [c.x, c.y].every((v) => Number.isFinite(v) && v > 0),
        `treeNodeCenter(${i}) = ${show(c)} should be finite and positive`
      ).toBe(true);
    });
  });

  it('every parent sits horizontally halfway between its left and right child slots', () => {
    INDICES.slice(0, 7).forEach((p) => {
      const left = treeNodeCenter(2 * p + 1);
      const right = treeNodeCenter(2 * p + 2);
      expect(
        fix(treeNodeCenter(p).x),
        `treeNodeCenter(${p}).x vs midpoint of children ${2 * p + 1} (${left.x}) and ${2 * p + 2} (${right.x})`
      ).toBe(fix((left.x + right.x) / 2));
    });
  });

  it('nodes on one level never overlap: neighbours are more than 2 * NODE_RADIUS apart', () => {
    [0, 1, 2, 3].forEach((depth) => {
      const level = INDICES.filter((i) => depthOf(i) === depth);
      level.slice(1).forEach((i) => {
        const gap = treeNodeCenter(i).x - treeNodeCenter(i - 1).x;
        expect(
          gap,
          `level ${depth}: x gap from index ${i - 1} to ${i} should exceed 2 * NODE_RADIUS = ${2 * R}`
        ).toBeGreaterThan(2 * R);
        if (depth === 3)
          expect(
            gap,
            `level 3 leaves ${i - 1} → ${i}: x gap should be at least LEAF_STEP_X = 64`
          ).toBeGreaterThanOrEqual(64);
      });
    });
  });

  it('y starts at TREE_TOP_Y and grows by exactly LEVEL_GAP_Y per level', () => {
    INDICES.forEach((i) =>
      expect(
        fix(treeNodeCenter(i).y),
        `treeNodeCenter(${i}).y should be 42 + depth ${Math.floor(Math.log2(i + 1))} * 76`
      ).toBe(specCenter(i).y)
    );
  });

  it.each([-1, 15, 1.5, NaN])('treeNodeCenter(%s) throws RangeError', (index) => {
    expect(
      () => treeNodeCenter(index),
      `treeNodeCenter(${index}) should throw RangeError: index outside 0..14`
    ).toThrow(RangeError);
  });
});

describe('treeEdgeCoords', () => {
  it('runs from the parent circumference to the child circumference along parent → child', () => {
    INDICES.slice(1).forEach((i) => {
      const p = specCenter(Math.floor((i - 1) / 2));
      const c = specCenter(i);
      const length = Math.hypot(c.x - p.x, c.y - p.y);
      const ux = (c.x - p.x) / length;
      const uy = (c.y - p.y) / length;
      const line = treeEdgeCoords(i);
      expect(
        [line.x1, line.y1, line.x2, line.y2].map(fix),
        `treeEdgeCoords(${i}) [x1, y1, x2, y2], parent ${show(p)}, child ${show(c)}: should start NODE_RADIUS from the parent toward the child and end NODE_RADIUS short of the child`
      ).toEqual([p.x + ux * R, p.y + uy * R, c.x - ux * R, c.y - uy * R].map(fix));
    });
  });

  it.each([0, -1, 15, 1.5])('treeEdgeCoords(%s) throws RangeError', (index) => {
    expect(
      () => treeEdgeCoords(index),
      `treeEdgeCoords(${index}) should throw RangeError: childIndex outside 1..14`
    ).toThrow(RangeError);
  });
});

describe('array strip', () => {
  it.each([
    { n: 1, want: 164 },
    { n: 7, want: 316 },
    { n: 15, want: 392 },
  ])('hand check: arrayTopY($n) is $want', ({ n, want }) => {
    expect(fix(arrayTopY(n)), `arrayTopY(${n})`).toBe(want);
  });

  it('arrayTopY(n) is the deepest node bottom plus TREE_ARRAY_GAP, below every node', () => {
    COUNTS.forEach((n) => {
      const deepest = Math.max(...INDICES.slice(0, n).map((i) => treeNodeCenter(i).y));
      expect(
        fix(arrayTopY(n)),
        `arrayTopY(${n}) should be deepest node y ${deepest} + NODE_RADIUS 26 + TREE_ARRAY_GAP 96`
      ).toBe(fix(deepest + R + 96));
      expect(
        arrayTopY(n),
        `arrayTopY(${n}) should be below the deepest node bottom ${deepest + R}`
      ).toBeGreaterThan(deepest + R);
    });
  });

  it.each([1, 7, 15])('%i cells sit left to right on one row, CELL_GAP apart, centred', (n) => {
    const cells = Array.from({ length: n }, (_, i) => arrayCellPos(i, n));
    cells.forEach((cell, i) => {
      expect(fixPoint(cell), `arrayCellPos(${i}, ${n}) top-left`).toEqual(
        fixPoint({ x: stripLeft(n) + i * PITCH, y: topY(n) })
      );
      if (i > 0)
        expect(
          fix(cell.x - (cells[i - 1].x + CELL)),
          `arrayCellPos(${i}, ${n}): gap after cell ${i - 1} should be CELL_GAP 4`
        ).toBe(4);
    });
    const left = cells[0].x;
    const right = cells[n - 1].x + CELL;
    expect(
      fix((left + right) / 2),
      `strip of ${n} cells spans ${left}..${right}; centre should be CENTER_X 340`
    ).toBe(340);
    expect(left, `strip of ${n} cells: leftmost x should be positive`).toBeGreaterThan(0);
  });

  it.each([1, 7, 15])('cell centres and index labels for %i cells follow the cell', (n) => {
    Array.from({ length: n }, (_, i) => i).forEach((i) => {
      const pos = arrayCellPos(i, n);
      expect(
        fixPoint(arrayCellCenter(i, n)),
        `arrayCellCenter(${i}, ${n}) should be the centre of the cell at ${show(pos)}`
      ).toEqual(fixPoint({ x: pos.x + CELL / 2, y: pos.y + CELL / 2 }));
      expect(
        fixPoint(arrayIndexLabelPos(i, n)),
        `arrayIndexLabelPos(${i}, ${n}) should be INDEX_OFFSET_Y 16 below the cell at ${show(pos)}`
      ).toEqual(fixPoint({ x: pos.x + CELL / 2, y: pos.y + CELL + 16 }));
    });
  });

  it.each([0, 16, -1, 1.5])('slotCount %s throws RangeError in every array helper', (n) => {
    [
      ['arrayTopY', () => arrayTopY(n)],
      ['arrayCellPos', () => arrayCellPos(0, n)],
      ['arrayCellCenter', () => arrayCellCenter(0, n)],
      ['arrayIndexLabelPos', () => arrayIndexLabelPos(0, n)],
    ].forEach(([name, call]) =>
      expect(
        call as () => unknown,
        `${name as string}(…, slotCount ${n}) should throw RangeError: slotCount outside 1..15`
      ).toThrow(RangeError)
    );
  });

  it.each([-1, 7, 0.5])('index %s with slotCount 7 throws RangeError', (i) => {
    [
      ['arrayCellPos', () => arrayCellPos(i, 7)],
      ['arrayCellCenter', () => arrayCellCenter(i, 7)],
      ['arrayIndexLabelPos', () => arrayIndexLabelPos(i, 7)],
    ].forEach(([name, call]) =>
      expect(
        call as () => unknown,
        `${name as string}(${i}, 7) should throw RangeError: index outside 0..6`
      ).toThrow(RangeError)
    );
  });
});

describe('stepBounds', () => {
  it('stepBounds(0) is null: nothing is drawn', () => {
    expect(stepBounds(0), 'stepBounds(0) should be null: nothing is drawn').toBeNull();
  });

  it.each([
    { count: 1, want: { x: 300, y: 2, width: 80, height: 236.5 } },
    { count: 7, want: { x: 108, y: 2, width: 464, height: 388.5 } },
    { count: 15, want: { x: 13, y: 2, width: 654, height: 464.5 } },
  ])('hand check: stepBounds($count) is $want', ({ count, want }) => {
    expect(fixBox(stepBounds(count)), `stepBounds(${count})`).toEqual(want);
  });

  it('for every count 1..15 is the padded box around all nodes, cells and index labels', () => {
    COUNTS.forEach((count) => {
      const box = stepBounds(count);
      expect(
        fixBox(box),
        `stepBounds(${count}) should be the PADDING 14 box around ${count} nodes, cells and index labels`
      ).toEqual(fixBox(specBox(count, INDICES.slice(0, count))));
      expect(
        [box?.x, box?.y, box?.width, box?.height].every((v) => Number.isFinite(v) && (v ?? 0) > 0),
        `stepBounds(${count}) = ${show(box)} should be finite and positive`
      ).toBe(true);
    });
  });

  it.each([-1, 16, 1.5])('stepBounds(%s) throws RangeError', (count) => {
    expect(
      () => stepBounds(count),
      `stepBounds(${count}) should throw RangeError: count outside 0..15`
    ).toThrow(RangeError);
  });
});

describe('stepFocus', () => {
  it('stepFocus(0, []) is null', () => {
    expect(stepFocus(0, []), 'stepFocus(0, []) should be null: nothing is drawn').toBeNull();
  });

  it.each([1, 7, 15])('stepFocus(%i, []) equals stepBounds of the same count', (count) => {
    expect(stepFocus(count, []), `stepFocus(${count}, []) vs stepBounds(${count})`).toEqual(
      stepBounds(count)
    );
  });

  it('hand check: stepFocus(15, [7]) frames leaf 7 and cell 7 with its label', () => {
    expect(fixBox(stepFocus(15, [7])), 'stepFocus(15, [7])').toEqual({
      x: 76,
      y: 230,
      width: 297,
      height: 236.5,
    });
  });

  it.each([
    { count: 1, indices: [0] },
    { count: 7, indices: [3] },
    { count: 7, indices: [6, 2] },
    { count: 15, indices: [0] },
    { count: 15, indices: [14] },
    { count: 15, indices: [3, 7] },
    { count: 15, indices: [6, 14] },
    { count: 15, indices: [0, 1] },
  ])(
    'stepFocus($count, $indices) frames those nodes and cells inside stepBounds',
    ({ count, indices }) => {
      const focus = stepFocus(count, indices);
      const label = `stepFocus(${count}, ${show(indices)})`;
      expect(
        fixBox(focus),
        `${label} should be the PADDING 14 box around those tree circles and array cells with labels`
      ).toEqual(fixBox(specBox(count, indices)));
      const whole = stepBounds(count) as DrawingBounds;
      expect(
        focus !== null && encloses(whole, focus),
        `${label} = ${show(focus)} should sit inside stepBounds(${count}) = ${show(whole)}`
      ).toBe(true);
    }
  );

  it.each([
    { count: 0, indices: [0], why: 'index 0 with no keys' },
    { count: 7, indices: [7], why: 'index 7 past the last of 7 keys' },
    { count: 7, indices: [-1], why: 'negative index' },
    { count: 7, indices: [1.5], why: 'non-integer index' },
    { count: 7, indices: [2, 9], why: 'second index 9 out of range' },
    { count: 7, indices: new Array<number>(1), why: 'sparse array: one hole, no index' },
    {
      count: 7,
      indices: Object.assign([] as number[], { 0: 0, 2: 2 }),
      why: 'sparse array: hole at position 1 between 0 and 2',
    },
    { count: -1, indices: [], why: 'negative count' },
    { count: 16, indices: [], why: 'count over 15' },
    { count: 1.5, indices: [], why: 'non-integer count' },
  ])('stepFocus($count, $indices) throws RangeError ($why)', ({ count, indices, why }) => {
    expect(
      () => stepFocus(count, indices),
      `stepFocus(${count}, ${show(indices)}) should throw RangeError: ${why}`
    ).toThrow(RangeError);
  });
});

describe('moveLastTreePoint and moveLastBounds', () => {
  const FROMS = INDICES.slice(1);
  /** 0.05, 0.06, … 0.95. */
  const SAMPLES = Array.from({ length: 91 }, (_, k) => fix(0.05 + k / 100));
  const rightX = (from: number) => (from === 6 ? 575 : from >= 11 ? 610 : null);

  it.each(FROMS)(
    'from %i: moveLastTreePoint(from, 0) is that node and moveLastTreePoint(from, 1) is the root',
    (from) => {
      expect(
        fixPoint(moveLastTreePoint(from, 0)),
        `moveLastTreePoint(${from}, 0) vs treeNodeCenter(${from})`
      ).toEqual(fixPoint(specCenter(from)));
      expect(
        fixPoint(moveLastTreePoint(from, 1)),
        `moveLastTreePoint(${from}, 1) vs treeNodeCenter(0)`
      ).toEqual(fixPoint(specCenter(0)));
    }
  );

  it.each([
    { from: 2, pos: 0.5, x: 404, y: 80, why: 'straight line, halfway' },
    { from: 3, pos: 0.225, x: 244, y: 194, why: 'slide along y = 194, halfway to CENTER_X' },
    { from: 3, pos: 0.45, x: 340, y: 194, why: 'slide ends at CENTER_X' },
    { from: 3, pos: 0.725, x: 340, y: 118, why: 'rise along CENTER_X, halfway to TREE_TOP_Y' },
    { from: 8, pos: 0.45, x: 340, y: 270, why: 'leaf slide ends at CENTER_X' },
    { from: 6, pos: 0.3, x: 575, y: 194, why: 'slide ends at rightX 575' },
    { from: 6, pos: 0.65, x: 516.25, y: 80, why: 'Bezier via (575, 42), halfway' },
    { from: 12, pos: 0.3, x: 610, y: 270, why: 'slide ends at rightX 610' },
  ])('hand check: moveLastTreePoint($from, $pos) is ($x, $y): $why', ({ from, pos, x, y, why }) => {
    expect(
      fixPoint(moveLastTreePoint(from, pos)),
      `moveLastTreePoint(${from}, ${pos}): ${why}`
    ).toEqual({ x, y });
  });

  it.each(FROMS)(
    'from %i: the moving node stays more than 2 * NODE_RADIUS from nodes 1..from - 1',
    (from) => {
      const close = SAMPLES.flatMap((pos) => {
        const p = moveLastTreePoint(from, pos);
        return INDICES.slice(1, from).flatMap((i) => {
          const c = specCenter(i);
          const d = Math.hypot(p.x - c.x, p.y - c.y);
          return d > 2 * R
            ? []
            : [`pos ${pos}: at ${show(fixPoint(p))}, ${fix(d)} px from node ${i} ${show(c)}`];
        });
      });
      expect(
        close,
        `moveLastTreePoint(${from}, 0.05..0.95) should clear every stationary node by more than ${2 * R} px`
      ).toEqual([]);
    }
  );

  it.each(FROMS)(
    'moveLastBounds(%i) encloses stepBounds(from + 1) and the moving circle all the way',
    (from) => {
      const box = moveLastBounds(from);
      const whole = stepBounds(from + 1) as DrawingBounds;
      const label = `moveLastBounds(${from}) = ${show(box)}`;
      expect(
        [box.x, box.y, box.width, box.height].every(Number.isFinite) &&
          box.width > 0 &&
          box.height > 0,
        `${label} should be finite with positive size`
      ).toBe(true);
      expect(
        encloses(box, whole),
        `${label} should enclose stepBounds(${from + 1}) = ${show(whole)}`
      ).toBe(true);
      expect(
        [box.x, box.y, box.height].map(fix),
        `${label}: only the right edge may grow past stepBounds(${from + 1}) = ${show(whole)}`
      ).toEqual([whole.x, whole.y, whole.height].map(fix));
      const right = rightX(from);
      if (right !== null)
        expect(
          box.x + box.width,
          `${label}: right edge should reach rightX ${right} + NODE_RADIUS + PADDING`
        ).toBeGreaterThanOrEqual(right + R + PAD - 1e-9);
      const outside = [0, ...SAMPLES, 1].flatMap((pos) => {
        const p = moveLastTreePoint(from, pos);
        const circle = { x: p.x - R, y: p.y - R, width: 2 * R, height: 2 * R };
        return encloses(box, circle) ? [] : [`pos ${pos}: circle ${show(circle)}`];
      });
      expect(outside, `${label} should hold the moving circle at every sampled pos`).toEqual([]);
    }
  );

  it.each([0, -1, 15, 1.5, NaN])(
    'from %s throws RangeError in moveLastTreePoint and moveLastBounds',
    (from) => {
      expect(
        () => moveLastTreePoint(from, 0.5),
        `moveLastTreePoint(${from}, 0.5): from outside 1..14`
      ).toThrow(RangeError);
      expect(() => moveLastBounds(from), `moveLastBounds(${from}): from outside 1..14`).toThrow(
        RangeError
      );
    }
  );
});
