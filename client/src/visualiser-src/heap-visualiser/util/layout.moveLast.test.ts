import { describe, expect, it } from 'vitest';
import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { HEAP_CAPACITY } from './heapState';
import { moveLastBounds, moveLastTreePoint, stepBounds } from './layout';

/** util/layout.ts against docs/heap.md step 2c: the MoveLastToRoot path and its bounds. */

const show = (value: unknown) => JSON.stringify(value);
const INDICES = Array.from({ length: HEAP_CAPACITY }, (_, i) => i);

/** Spec numbers written out by hand, so a wrong constant can't hide in the expected values. */
const R = 26;
const PAD = 14;
const specCenter = (i: number) => {
  const depth = Math.floor(Math.log2(i + 1));
  const offset = i - (2 ** depth - 1);
  const step = 64 * 2 ** (3 - depth);
  return { x: 340 + (offset - (2 ** depth - 1) / 2) * step, y: 42 + depth * 76 };
};

/** Rounded to 6 decimals, and -0 to 0, so float noise can't fail an exact comparison. */
const fix = (v: number) => Math.round(v * 1e6) / 1e6 + 0;
const fixPoint = (p: { x: number; y: number }) => ({ x: fix(p.x), y: fix(p.y) });

const encloses = (outer: DrawingBounds, inner: DrawingBounds) =>
  outer.x <= inner.x + 1e-9 &&
  outer.y <= inner.y + 1e-9 &&
  outer.x + outer.width >= inner.x + inner.width - 1e-9 &&
  outer.y + outer.height >= inner.y + inner.height - 1e-9;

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
