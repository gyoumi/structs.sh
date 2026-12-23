// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { RECORDINGS } from '@/Services/compiler/__tests__/pageRecordings';
import { compareOperations } from '@/test/bstStepRuns';
import { COMPARISON_TIMEOUT } from '@/test/bstStepParity';
import { stubSvgLayout } from '@/test/svgLayout';
import bst from '../c/bst.c?session';

// The compiled BST page against today's, for the page's 63 recordings: each
// case's data is loaded on both, today's GraphicalBST runs the operation, and
// BSTStepAnimationProducer plays bstSteps' steps from a real run of bst.c.
// Everything visible, the step times, the highlighted line, the stage's bounds
// and an insert's counters have to be the same all through the animation.
// Needs the instrumenter built first: `pnpm run instrumenter`.

stubSvgLayout();
vi.setConfig({ testTimeout: COMPARISON_TIMEOUT });
beforeEach(() => setCanvasTheme(canvasThemes.light));
afterEach(() => setCanvasTheme());

describe('BSTStepAnimationProducer plays exactly like the page', () => {
  it.each(RECORDINGS)('$name', async ({ name, case: { data, operation } }) => {
    const { visibleAtRest, expectedAtRest } = await compareOperations(
      `recording ${name}`,
      bst,
      data,
      [operation]
    );
    expect(
      visibleAtRest,
      `recording ${name}: things the page shows at rest before and after ${operation.command}(${operation.args}), 2 per node and 2 per link, or the comparison saw nothing`
    ).toEqual(expectedAtRest);
  });
});
