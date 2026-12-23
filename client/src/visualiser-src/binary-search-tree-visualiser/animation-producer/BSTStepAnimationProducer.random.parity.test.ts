// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { CLASSES, classOf, randomCases } from '@/test/bstStepCases';
import { COMPARISON_TIMEOUT, describeOp } from '@/test/bstStepParity';
import { compareOperations } from '@/test/bstStepRuns';
import { stubSvgLayout } from '@/test/svgLayout';
import bst from '../c/bst.c?session';

// The compiled BST page against today's on seeded random trees, with one
// random operation each, 8 of each of the 7 kinds (see bstStepCases.ts).
// Needs the instrumenter built first: `pnpm run instrumenter`.

const CASES = randomCases(20261223, 8);

stubSvgLayout();
vi.setConfig({ testTimeout: COMPARISON_TIMEOUT });
beforeEach(() => setCanvasTheme(canvasThemes.light));
afterEach(() => setCanvasTheme());

describe('BSTStepAnimationProducer plays exactly like the page on random trees', () => {
  it('has a case of every kind of operation, and every shape of tree each one handles differently', () => {
    const seen = new Set(CASES.map(({ data, op }) => classOf(data, op)));
    const missing = Object.values(CLASSES)
      .flat()
      .filter((wanted) => !seen.has(wanted));
    expect(
      missing,
      `randomCases(20261223, 8) gave these classes: ${[...seen].join('; ')}. Missing`
    ).toEqual([]);
  });

  it.each(CASES)('seed $seed: $wanted', async ({ seed, data, op, wanted }) => {
    const label = `seed ${seed}, ${wanted}, ${describeOp(op)}`;
    const { visibleAtRest, expectedAtRest } = await compareOperations(label, bst, data, [op]);
    expect(
      visibleAtRest,
      `${label} on [${data}]: things the page shows at rest before and after, 2 per node and 2 per link, or the comparison saw nothing`
    ).toEqual(expectedAtRest);
  });
});
