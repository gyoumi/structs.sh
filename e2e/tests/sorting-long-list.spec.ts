import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import type { SortingStep } from '../support/sorting-drawing';
import { describeRun, SORTS, SortingPage, sortingRecording } from '../support/sorting-runs';

/**
 * Each sort on a 30-value list, more than New ever draws, stepped one step at a time from the start to
 * the end. On a desktop the code line after every step is compared with the recording in
 * e2e/fixtures/sorting-runs/every-input.json ("long"), and on a desktop and a phone the bars each step
 * works on (lit, or moved within the drawing) and the pointers must be wholly on screen, inside the stage, after every step.
 * A run takes 300 to 1044 steps, so each test has ten minutes.
 */

const recording = sortingRecording();
const LONG = recording.inputs.long;
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

/** Each bar or pointer a step worked on that was off screen, as `step N: ...`; the first 40, then how many more. */
const offScreenSteps = (steps: SortingStep[]): string[] => {
  const all = steps.flatMap((step) => step.offScreen.map((what) => `step ${step.step}: ${what}`));
  return all.length > 40 ? [...all.slice(0, 40), `... and ${all.length - 40} more`] : all;
};

test.describe('sorting a 30-value list', () => {
  test.describe.configure({ timeout: 600_000 });

  test.describe('on a 1440x900 desktop', () => {
    test.use({ viewport: WIDE });

    for (const sort of SORTS) {
      const recorded = recording.runs[sort].long;
      const ctx = describeRun(sort, LONG, ' (30 values) at 1440x900, 5×');

      test(`${sort} sort ends sorted in ${recorded.steps} steps, marks the recorded code line after each, and keeps the work on screen`, async ({ page, visualiser }) => {
        const sorting = new SortingPage(page, visualiser);
        await sorting.open(LONG);
        await sorting.runSortFromTheStart(sort, recorded.steps, ctx);
        const steps = await sorting.drawing.stepToTheEnd(`${ctx}, Back to the start, then Next step to the end`, { views: false });
        expect(
          steps.map((step) => step.line),
          `${ctx}, Back to the start, then Next step ${recorded.steps} times: the code line marked after each step (1-based; null is no line)`,
        ).toEqual(recorded.lines);
        expect(
          offScreenSteps(steps),
          `${ctx}, Back to the start, then Next step to the end: after every step, the bars it lit or moved and the pointers should be wholly on screen inside the stage; received each one that wasn't`,
        ).toEqual([]);
        await sorting.expectEnded(recorded.steps, recorded.end, `${ctx}, stepped to the last step: the values should be in order`);
      });
    }
  });

  test.describe('on a 390x844 phone', () => {
    test.use(PHONE);

    for (const sort of SORTS) {
      const recorded = recording.runs[sort].long;
      const ctx = describeRun(sort, LONG, ' (30 values) at 390x844, 5×');

      test(`${sort} sort keeps the bars each step works on on screen at every one of its ${recorded.steps} steps`, async ({ page, visualiser }) => {
        const sorting = new SortingPage(page, visualiser);
        await sorting.open(LONG);
        await sorting.runSort(sort, ctx);
        await visualiser.transport.rewind();
        const steps = await sorting.drawing.stepToTheEnd(`${ctx}, Back to the start, then Next step to the end`, { views: false });
        expect(steps, `${ctx}, Back to the start, then Next step to the end: one entry per step the run took`).toHaveLength(recorded.steps);
        expect(
          offScreenSteps(steps),
          `${ctx}, Back to the start, then Next step to the end: after every step, the bars it lit or moved and the pointers should be wholly on screen inside the stage; received each one that wasn't`,
        ).toEqual([]);
        await expect
          .poll(async () => ({ button: (await visualiser.transport.playButton())?.name, values: await visualiser.values() }), {
            message: `${ctx}, stepped to the last step: Replay should be offered and the values in order`,
          })
          .toEqual({ button: 'Replay', values: recorded.end });
      });
    }
  });
});
