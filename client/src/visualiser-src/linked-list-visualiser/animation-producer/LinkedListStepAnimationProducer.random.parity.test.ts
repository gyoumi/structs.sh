// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { describeListOp } from '@/Services/compiler/__tests__/listStepsTestKit';
import { COMPARISON_TIMEOUT } from '@/test/bstStepParity';
import { compareListOperations, LIST_CLASSES, randomListCases } from '@/test/listStepRuns';
import { stubSvgLayout } from '@/test/svgLayout';

// The compiled linked list page against today's on seeded random lists of 0 to
// 8 values, drawn from a few between -99 and 99 so they repeat, with each
// operation's kinds of case in turn. Indexes are only ones the page's form
// accepts. Needs the instrumenter built first: `pnpm run instrumenter`.

stubSvgLayout({ groups: true });
vi.setConfig({ testTimeout: COMPARISON_TIMEOUT });
beforeEach(() => setCanvasTheme(canvasThemes.light));
afterEach(() => setCanvasTheme());

const CASES = randomListCases(20261225, 8);

describe('the random cases', () => {
  it('cover every kind of case of every operation, with repeated and negative values', () => {
    const covered = new Set(CASES.map(({ op, wanted }) => `${op.command}: ${wanted}`));
    const missing = Object.entries(LIST_CLASSES).flatMap(([command, classes]) =>
      classes.filter((c) => !covered.has(`${command}: ${c}`)).map((c) => `${command}: ${c}`)
    );
    expect(missing, 'kinds of case no random case has').toEqual([]);
    const values = CASES.flatMap(({ data }) => data);
    expect(
      CASES.some(({ data }) => new Set(data).size < data.length),
      `a random list with a value twice, among ${CASES.map(({ data }) => `[${data}]`).join(' ')}`
    ).toBe(true);
    expect(
      values.some((v) => v < 0),
      `a negative value among [${values}]`
    ).toBe(true);
  });
});

describe('LinkedListStepAnimationProducer plays random lists like the page', () => {
  it.each(CASES)('seed $seed: $op.command, $wanted', async ({ seed, data, op, wanted }) => {
    const { visibleAtRest, expectedAtRest } = await compareListOperations(
      `seed ${seed}, ${wanted}`,
      data,
      [op]
    );
    expect(
      visibleAtRest,
      `seed ${seed}: ${describeListOp(op)} on [${data}]: things the page shows at rest before and after, or the comparison saw nothing`
    ).toEqual(expectedAtRest);
  });
});
