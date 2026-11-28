import { describe, expect, it } from 'vitest';
import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { HEAP_CAPACITY } from './heapState';
import {
  CELL_GAP,
  CELL_PITCH,
  CELL_SIZE,
  CELL_VALUE_FONT_SIZE,
  CENTER_X,
  FADE_MS,
  INDEX_FONT_SIZE,
  INDEX_OFFSET_Y,
  LEAF_STEP_X,
  LEVEL_GAP_Y,
  NODE_DIAMETER,
  NODE_RADIUS,
  NODE_VALUE_FONT_SIZE,
  PADDING,
  SWAP_MS,
  TREE_ARRAY_GAP,
  TREE_TOP_Y,
  arrayCellCenter,
  arrayCellPos,
  arrayIndexLabelPos,
  arrayTopY,
  depthOf,
  parentIndex,
  stepBounds,
  stepFocus,
  treeEdgeCoords,
  treeNodeCenter,
} from './layout';

/** util/layout.ts against docs/heap.md step 2b: the tree and array geometry and Stage framing. */

const show = (value: unknown) => JSON.stringify(value);
const INDICES = Array.from({ length: HEAP_CAPACITY }, (_, i) => i);
const COUNTS = Array.from({ length: HEAP_CAPACITY }, (_, i) => i + 1);

/** Spec numbers written out by hand, so a wrong constant can't hide in the expected values. */
const R = 26;
const PAD = 14;
const CELL = 38;
const PITCH = 42;
const LABEL_BOTTOM = 16 + 13 / 2;
const topY = (count: number) => 42 + Math.floor(Math.log2(count)) * 76 + R + 40;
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

describe('layout constants', () => {
  it.each([
    { name: 'NODE_DIAMETER', actual: NODE_DIAMETER, expected: 50 },
    { name: 'NODE_RADIUS', actual: NODE_RADIUS, expected: 26 },
    { name: 'LEAF_STEP_X', actual: LEAF_STEP_X, expected: 64 },
    { name: 'LEVEL_GAP_Y', actual: LEVEL_GAP_Y, expected: 76 },
    { name: 'TREE_TOP_Y', actual: TREE_TOP_Y, expected: 42 },
    { name: 'TREE_ARRAY_GAP', actual: TREE_ARRAY_GAP, expected: 40 },
    { name: 'CELL_SIZE', actual: CELL_SIZE, expected: 38 },
    { name: 'CELL_GAP', actual: CELL_GAP, expected: 4 },
    { name: 'CELL_PITCH', actual: CELL_PITCH, expected: 42 },
    { name: 'INDEX_OFFSET_Y', actual: INDEX_OFFSET_Y, expected: 16 },
    { name: 'INDEX_FONT_SIZE', actual: INDEX_FONT_SIZE, expected: 13 },
    { name: 'NODE_VALUE_FONT_SIZE', actual: NODE_VALUE_FONT_SIZE, expected: 20 },
    { name: 'CELL_VALUE_FONT_SIZE', actual: CELL_VALUE_FONT_SIZE, expected: 17 },
    { name: 'FADE_MS', actual: FADE_MS, expected: 350 },
    { name: 'SWAP_MS', actual: SWAP_MS, expected: 450 },
    { name: 'CENTER_X', actual: CENTER_X, expected: 340 },
    { name: 'PADDING', actual: PADDING, expected: 14 },
  ])('$name is $expected', ({ name, actual, expected }) => {
    expect(actual, `layout.ts export ${name}: expected ${expected}, got ${show(actual)}`).toBe(
      expected
    );
  });
});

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
    { n: 1, want: 108 },
    { n: 7, want: 260 },
    { n: 15, want: 336 },
  ])('hand check: arrayTopY($n) is $want', ({ n, want }) => {
    expect(fix(arrayTopY(n)), `arrayTopY(${n})`).toBe(want);
  });

  it('arrayTopY(n) is the deepest node bottom plus TREE_ARRAY_GAP, below every node', () => {
    COUNTS.forEach((n) => {
      const deepest = Math.max(...INDICES.slice(0, n).map((i) => treeNodeCenter(i).y));
      expect(
        fix(arrayTopY(n)),
        `arrayTopY(${n}) should be deepest node y ${deepest} + NODE_RADIUS 26 + TREE_ARRAY_GAP 40`
      ).toBe(fix(deepest + R + 40));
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
    { count: 1, want: { x: 300, y: 2, width: 80, height: 180.5 } },
    { count: 7, want: { x: 108, y: 2, width: 464, height: 332.5 } },
    { count: 15, want: { x: 13, y: 2, width: 654, height: 408.5 } },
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
      height: 180.5,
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
