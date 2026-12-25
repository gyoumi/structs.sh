// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import {
  describeListOp,
  LIST_RECORDINGS,
  writtenRecording,
} from '@/Services/compiler/__tests__/listStepsTestKit';
import { COMPARISON_TIMEOUT, COMPILED, freshStages, pausedController } from '@/test/bstStepParity';
import { compareListOperations, loadedListPair, onList } from '@/test/listPageParity';
import { writtenStage } from '@/test/listNotation';
import { LIST_CLASSES, randomListCases } from '@/test/listStepRuns';
import { stubSvgLayout } from '@/test/svgLayout';

// The linked list page on linked_list.c (step 5d in docs/structs-compiler.md)
// against the hand-written list it replaced (test/handWrittenList), for the
// page's 27 recordings and seeded random lists: GraphicalLinkedList's own
// operations, as the page calls them, played next to the hand-written page's.
// Everything visible, the step times, the highlighted line, the stage's
// bounds and focus have to be the same all through each animation, the code
// shown the same apart from append's semicolon, and the list the same
// afterwards. Needs the instrumenter built first: `pnpm run instrumenter`.

stubSvgLayout({ groups: true });
vi.setConfig({ testTimeout: COMPARISON_TIMEOUT });
beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  freshStages();
});
afterEach(() => setCanvasTheme());

describe('GraphicalLinkedList on linked_list.c, the page’s 27 recordings', () => {
  it.each(LIST_RECORDINGS)(
    '$name: plays like the hand-written page',
    ({ name, case: { data, operation } }) => {
      const { visibleAtRest, expectedAtRest } = compareListOperations(
        `recording ${name}`,
        data,
        [operation],
        data.length > 10 ? 50 : 20
      );
      expect(
        visibleAtRest,
        `recording ${name}: things the page shows at rest before and after ${describeListOp(operation)} (the word head; with nodes, the head arrow and arrowhead, 2 per node and 2 per link), or the comparison saw nothing`
      ).toEqual(expectedAtRest);
    }
  );

  it.each(LIST_RECORDINGS)(
    '$name: shows what the browser recorded at the end of every step',
    (recording) => {
      const {
        name,
        case: { data, operation },
      } = recording;
      const { list } = loadedListPair(data);
      const controller = pausedController(onList(list, operation));
      const shown = controller.stepTimes.map((time) => {
        controller.seekTime(time);
        return { line: controller.currentLine, ...writtenStage(COMPILED) };
      });
      expect(
        shown,
        `recording ${name}: GraphicalLinkedList.${describeListOp(operation)} on [${data}], each step's highlighted line and drawing (head, row, below, pointers in e2e/support/list-notation.ts's notation) at its end, against the recording in e2e/fixtures/visualiser-steps/linked-lists`
      ).toEqual(writtenRecording(recording));
    }
  );
});

const CASES = randomListCases(20261227, 8);

describe('GraphicalLinkedList on linked_list.c, random lists', () => {
  it('has a case of every kind of every operation, with repeated values', () => {
    const covered = new Set(CASES.map(({ op, wanted }) => `${op.command}: ${wanted}`));
    const missing = Object.entries(LIST_CLASSES).flatMap(([command, classes]) =>
      classes.filter((c) => !covered.has(`${command}: ${c}`)).map((c) => `${command}: ${c}`)
    );
    expect(missing, 'randomListCases(20261227, 8): kinds of case no random case has').toEqual([]);
    expect(
      CASES.some(({ data }) => new Set(data).size < data.length),
      `a random list with a value twice, among ${CASES.map(({ data }) => `[${data}]`).join(' ')}`
    ).toBe(true);
  });

  it.each(CASES)('seed $seed: $op.command, $wanted', ({ seed, data, op, wanted }) => {
    const { visibleAtRest, expectedAtRest } = compareListOperations(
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
