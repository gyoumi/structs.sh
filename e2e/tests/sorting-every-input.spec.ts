import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { describeRun, SORTS, SortingPage, sortingRecording } from '../support/sorting-runs';

/**
 * Every sort on every kind of input: the values it ends with, how many steps it takes, and the code line
 * marked after each step. What each run shows is compared with e2e/fixtures/sorting-runs/every-input.json,
 * recorded from today's build at 5× (the file's `about` says how, and which runs were checked by hand
 * against the sort code). The 30-value list is in sorting-long-list.spec.ts, which also checks the work
 * stays on screen.
 *
 * Every sort of one value or none has one step, on the last line of its code that ran, which the last test
 * checks the recording says.
 */

const recording = sortingRecording();
const SMALL_INPUTS = Object.keys(recording.inputs).filter((name) => name !== 'long');

test.describe('sorting on every kind of input', () => {
  test.use({ viewport: WIDE });

  for (const sort of SORTS) {
    test.describe(`${sort} sort`, () => {
      for (const input of SMALL_INPUTS) {
        const values = recording.inputs[input];
        const recorded = recording.runs[sort][input];
        const ctx = describeRun(sort, values, ` (${input}) at 5×`);

        test(`on ${input}: ends with the recorded values in ${recorded.steps} steps, marking the recorded code line after each`, async ({ page, visualiser }) => {
          const sorting = new SortingPage(page, visualiser);
          await sorting.open(values);
          await sorting.runSort(sort, ctx);
          await sorting.expectEnded(
            recorded.steps,
            recorded.end,
            `${ctx}: the run should play to its end by itself in ${recorded.steps} steps (Replay offered) and leave [${recorded.end.join(', ')}]`,
          );
          const steps = await sorting.stepFromTheStart(ctx, { views: false });
          expect(
            steps.map((step) => step.line),
            `${ctx}, Back to the start, then Next step ${recorded.steps} times: the code line marked after each step (1-based; null is no line)`,
          ).toEqual(recorded.lines);
          await sorting.expectEnded(recorded.steps, recorded.end, `${ctx}, Back to the start, then stepped one step at a time to the last step: it should end where playing it did`);
        });
      }
    });
  }

  test('the recording has one step for each sort of one value or none, on the last line that ran', () => {
    const lastLine = { bubble: [2], insertion: [3], selection: [2], merge: [3], quick: [4] };
    for (const input of ['one value', 'empty']) {
      const lines = Object.fromEntries(SORTS.map((sort) => [sort, recording.runs[sort][input].lines]));
      expect(
        lines,
        `e2e/fixtures/sorting-runs/every-input.json, every sort on ${input} [${recording.inputs[input].join(', ')}]: the lines marked, one for the loop or \`if\` that finds nothing to sort`,
      ).toEqual(lastLine);
    }
  });
});
