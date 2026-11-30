// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { actualNodeDiameter } from '@/visualiser-src/common/constants';
import { lineDiffY } from '@/visualiser-src/common/settings';
import { boxWidth, textCy, whitespace } from '@/visualiser-src/sorting-visualiser/util/constants';
import { getBarHeight, getCx, getX, getY } from '@/visualiser-src/sorting-visualiser/util/helpers';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { barsOffset, stepBounds, stepFocus, treeSlot } from './layout';

/**
 * util/layout.ts against docs/heap.md step 2b: tree slots, the bars group's offset, and the
 * bounds Stage frames. Index labels are only checked against a real drawing, in
 * data-structure/heapScene.bounds.test.ts, because the spec leaves their exact y open.
 */

afterEach(() => setCanvasTheme());

const show = (value: unknown) => JSON.stringify(value);
const round = (v: number) => Math.round(v * 1000) / 1000 + 0;
const SLOTS = Array.from({ length: 15 }, (_, i) => i);
const COUNTS = Array.from({ length: 15 }, (_, i) => i + 1);
const depth = (i: number) => Math.floor(Math.log2(i + 1));
/** Two bar pitches: 2 * (boxWidth 50 + whitespace 10) = 120. */
const LEAF_PITCH = 2 * (boxWidth + whitespace);
const GAP = 40;
const R = actualNodeDiameter / 2;
const TEXT_HALF = 8;
const SCALES = [
  { name: 'default canvas theme (sortBarScale 1)', theme: {} },
  { name: 'light theme (sortBarScale 2.2)', theme: canvasThemes.light },
  { name: 'dark theme (sortBarScale 2.2)', theme: canvasThemes.dark },
];

type Box = { x: number; y: number; width: number; height: number };
const boxText = (b: Box | null | undefined) =>
  b ? `{x ${round(b.x)}, y ${round(b.y)}, w ${round(b.width)}, h ${round(b.height)}}` : String(b);
const contains = (outer: Box | null | undefined, inner: Box) =>
  !!outer &&
  inner.x >= outer.x - 0.5 &&
  inner.y >= outer.y - 0.5 &&
  inner.x + inner.width <= outer.x + outer.width + 0.5 &&
  inner.y + inner.height <= outer.y + outer.height + 0.5;
const around = (x: number, y: number, half: number): Box => ({
  x: x - half,
  y: y - half,
  width: 2 * half,
  height: 2 * half,
});

/** The circle, tallest possible bar (key 99) and value number for index i of `count` keys. */
const partsOf = (count: number, i: number): Record<string, Box> => {
  const s = treeSlot(i);
  const o = barsOffset(count);
  return {
    [`node ${i} circle around ${show(s)}`]: around(s.x, s.y, R),
    [`bar ${i} with key 99`]: {
      x: getX(i) + o.x,
      y: getY(99) + o.y,
      width: boxWidth,
      height: getBarHeight(99),
    },
    [`bar ${i} value number`]: around(getCx(i) + o.x, textCy + o.y, TEXT_HALF),
  };
};
const missing = (outer: Box | null, parts: Record<string, Box>) =>
  Object.entries(parts)
    .filter(([, b]) => !contains(outer, b))
    .map(([name, b]) => `${name} ${boxText(b)}`);

describe('treeSlot', () => {
  it.each(SLOTS)('treeSlot(%i) is a finite point', (i) => {
    const s = treeSlot(i);
    expect(
      Number.isFinite(s?.x) && Number.isFinite(s?.y),
      `treeSlot(${i}) should be a finite {x, y}, got ${show(s)}`
    ).toBe(true);
  });

  it.each(SLOTS)('treeSlot(%i) sits lineDiffY (75) per level below the root', (i) => {
    const dy = treeSlot(i).y - treeSlot(0).y;
    expect(
      round(dy),
      `treeSlot(${i}).y - treeSlot(0).y: slot ${i} is on level ${depth(i)}, so want ${depth(i)} * lineDiffY ${lineDiffY}`
    ).toBe(depth(i) * lineDiffY);
  });

  it('leaves 7..14 are 120 apart, left to right', () => {
    const gaps = SLOTS.slice(8).map((i) => round(treeSlot(i).x - treeSlot(i - 1).x));
    expect(
      gaps,
      `treeSlot(i).x - treeSlot(i - 1).x for leaves i = 8..14: want 2 * (boxWidth + whitespace) = ${LEAF_PITCH} each`
    ).toEqual(Array(7).fill(LEAF_PITCH));
  });

  it.each(SLOTS.slice(0, 7))('parent slot %i sits halfway between its two child slots', (i) => {
    const [l, r] = [treeSlot(2 * i + 1), treeSlot(2 * i + 2)];
    expect(
      round(treeSlot(i).x),
      `treeSlot(${i}).x: want the midpoint of child slots ${2 * i + 1} (x ${l.x}) and ${2 * i + 2} (x ${r.x})`
    ).toBe(round((l.x + r.x) / 2));
  });

  it.each([-1, 15, 16, 1.5, NaN, Infinity])('treeSlot(%s) throws RangeError', (i) => {
    expect(() => treeSlot(i), `treeSlot(${i}): want RangeError, slots are 0..14`).toThrow(
      RangeError
    );
  });
});

describe('barsOffset', () => {
  it.each(SCALES.flatMap(({ name, theme }) => COUNTS.map((count) => ({ name, theme, count }))))(
    '$name: barsOffset($count) centres the row under the root',
    ({ theme, count }) => {
      setCanvasTheme(theme);
      const o = barsOffset(count);
      const centre = o.x + (getX(0) + getX(count - 1) + boxWidth) / 2;
      expect(
        round(centre),
        `barsOffset(${count}) = ${show(o)}: centre of the ${count} bars (getX(0) to getX(${count - 1}) + boxWidth) plus offset x should be treeSlot(0).x`
      ).toBe(round(treeSlot(0).x));
    }
  );

  it.each(SCALES.flatMap(({ name, theme }) => COUNTS.map((count) => ({ name, theme, count }))))(
    '$name: barsOffset($count) puts a key-99 bar 40 below the deepest circles',
    ({ theme, count }) => {
      setCanvasTheme(theme);
      const o = barsOffset(count);
      const deepest = depth(count - 1);
      const circlesBottom = treeSlot(2 ** deepest - 1).y + R;
      expect(
        round(getY(99) + o.y - circlesBottom),
        `barsOffset(${count}) = ${show(o)}: top of a key-99 bar (getY(99) ${round(getY(99))} + offset y) minus the bottom of level ${deepest}'s circles (${circlesBottom}) should be the ${GAP} gap`
      ).toBe(GAP);
    }
  );
});

describe('stepBounds and stepFocus', () => {
  it('are null for an empty heap', () => {
    expect(stepBounds(0), 'stepBounds(0): nothing to frame, want null').toBeNull();
    expect(stepFocus(0, []), 'stepFocus(0, []): nothing to frame, want null').toBeNull();
  });

  it.each(SCALES.flatMap(({ name, theme }) => COUNTS.map((count) => ({ name, theme, count }))))(
    '$name: stepBounds($count) and stepFocus($count, []) enclose every circle, bar and number',
    ({ theme, count }) => {
      setCanvasTheme(theme);
      const parts = Object.assign({}, ...SLOTS.slice(0, count).map((i) => partsOf(count, i)));
      const bounds = stepBounds(count);
      expect(
        missing(bounds, parts),
        `stepBounds(${count}) = ${boxText(bounds)}: parts of the resting drawing it leaves out`
      ).toEqual([]);
      const focus = stepFocus(count, []);
      expect(
        missing(focus, parts),
        `stepFocus(${count}, []) = ${boxText(focus)} should be the whole drawing; parts it leaves out`
      ).toEqual([]);
    }
  );

  it.each(
    SCALES.flatMap(({ name, theme }) =>
      [1, 7, 15].flatMap((count) => SLOTS.slice(0, count).map((i) => ({ name, theme, count, i })))
    )
  )(
    '$name: stepFocus($count, [$i]) encloses node $i, bar $i and its number',
    ({ theme, count, i }) => {
      setCanvasTheme(theme);
      const focus = stepFocus(count, [i]);
      expect(
        missing(focus, partsOf(count, i)),
        `stepFocus(${count}, [${i}]) = ${boxText(focus)}: parts of index ${i} it leaves out`
      ).toEqual([]);
    }
  );

  it('stepFocus(15, [1, 3]) encloses both indices', () => {
    setCanvasTheme(canvasThemes.light);
    const focus = stepFocus(15, [1, 3]);
    expect(
      missing(focus, { ...partsOf(15, 1), ...partsOf(15, 3) }),
      `stepFocus(15, [1, 3]) = ${boxText(focus)}: parts it leaves out`
    ).toEqual([]);
  });

  it.each([
    { what: 'new Array(1), one hole', indices: new Array<number>(1) },
    { what: '[0, <hole>, 2]', indices: Object.assign(new Array<number>(3), { 0: 0, 2: 2 }) },
    { what: '[<hole>, 3]', indices: Object.assign(new Array<number>(2), { 1: 3 }) },
  ])('stepFocus(7, $what) throws RangeError', ({ what, indices }) => {
    let outcome: string;
    try {
      outcome = `no error; it returned ${boxText(stepFocus(7, indices))}`;
    } catch (error) {
      outcome = error instanceof RangeError ? 'RangeError' : String(error);
    }
    expect(
      outcome,
      `stepFocus(7, ${what}): a hole is not an index, want RangeError rather than skipping it`
    ).toBe('RangeError');
  });

  it('stepFocus(15, [14]) is narrower than the whole drawing and leaves the root out', () => {
    setCanvasTheme(canvasThemes.light);
    const focus = stepFocus(15, [14]);
    const whole = stepBounds(15);
    expect(
      (focus?.width ?? Infinity) < (whole?.width ?? 0),
      `stepFocus(15, [14]) = ${boxText(focus)} should be narrower than stepBounds(15) = ${boxText(whole)}`
    ).toBe(true);
    [0, 7].forEach((slot) => {
      const s = treeSlot(slot);
      expect(
        contains(focus, around(s.x, s.y, 0)),
        `stepFocus(15, [14]) = ${boxText(focus)} should not reach slot ${slot}'s centre ${show(s)}`
      ).toBe(false);
    });
  });

  it('stepBounds follows the theme: taller bars in a 2.2 sortBarScale theme', () => {
    setCanvasTheme();
    const plain = stepBounds(15);
    setCanvasTheme(canvasThemes.light);
    const tall = stepBounds(15);
    expect(
      (tall?.height ?? 0) > (plain?.height ?? Infinity),
      `stepBounds(15) height: light theme (sortBarScale 2.2) ${boxText(tall)} should be taller than default (sortBarScale 1) ${boxText(plain)}`
    ).toBe(true);
  });
});
