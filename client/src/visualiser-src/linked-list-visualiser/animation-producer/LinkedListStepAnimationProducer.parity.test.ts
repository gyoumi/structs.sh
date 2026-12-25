// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { describeListOp, LIST_RECORDINGS } from '@/Services/compiler/__tests__/listStepsTestKit';
import { COMPARISON_TIMEOUT } from '@/test/bstStepParity';
import { compareListOperations } from '@/test/listStepRuns';
import { stubSvgLayout } from '@/test/svgLayout';

// The compiled linked list page against today's, for the page's 27
// recordings: each case's data is loaded on both, today's page (the
// hand-written list in test/handWrittenList) runs the operation, and
// LinkedListStepAnimationProducer plays
// linkedListSteps' steps from a real run of linked_list.c. Everything visible
// (circles, labels, arrows and arrowheads, the head arrow and the word head,
// the curr and prev markers), the step times, the highlighted line, the
// stage's bounds and focus have to be the same all through the animation, and
// the list the same afterwards. Needs the instrumenter built first:
// `pnpm run instrumenter`.

stubSvgLayout({ groups: true });
vi.setConfig({ testTimeout: COMPARISON_TIMEOUT });
beforeEach(() => setCanvasTheme(canvasThemes.light));
afterEach(() => setCanvasTheme());

describe('LinkedListStepAnimationProducer plays exactly like the page', () => {
  it.each(LIST_RECORDINGS)('$name', async ({ name, case: { data, before, operation } }) => {
    const { visibleAtRest, expectedAtRest } = await compareListOperations(
      `recording ${name}`,
      data,
      [operation],
      { before, every: data.length > 10 ? 50 : 20 }
    );
    expect(
      visibleAtRest,
      `recording ${name}: things the page shows at rest before and after ${describeListOp(operation)} (the word head; with nodes, the head arrow and arrowhead, 2 per node and 2 per link), or the comparison saw nothing`
    ).toEqual(expectedAtRest);
  });
});
