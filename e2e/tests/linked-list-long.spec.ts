import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { workedOnOffScreen, type ListStep } from '../support/list-drawing';
import { compareSteps, describeListRun, listFaults, ListPage, longListRecording, LONG_LIST, pointerPlaces, type ListOperation, type ListShown } from '../support/list-runs';

/**
 * Every operation on a 20-node list, longer than New ever draws, stepped one Next step at a time from the start
 * at 5×, on a 1440x900 desktop and a 390x844 phone, with the same checks on both. After every step:
 *
 * - The code line and the whole drawing (`describeList`'s notation: each node's value, colour and arrow, the head
 *   arrow, a node below the row, and where `curr` and `prev` sit) match the recording of today's build in
 *   e2e/fixtures/list-runs/long.json, whose `about` says how it was made. So a long delete that never draws its
 *   bypass arrow, or a long search that leaves every node plain, fails at the step where it differs.
 * - `curr` and `prev` sit where the walk has got to: each moves one node per step, and both are hidden once the
 *   operation ends. Pinned as `curr@<place> prev@<place>`, row places counted from 0 at the head, `-` when hidden.
 * - No node is narrower than 24px, and the node being worked on (the one `curr` is under, or a new one) is wholly on
 *   screen inside the stage with `curr`, by what it paints, and not under the stage's own controls (the zoom buttons, the
 *   topic chip). 20 nodes don't fit either screen at that size, so the stage pans ("A smallest size for lists and hash
 *   tables" in 11b, section 28 of docs/structs-compiler.md); how it looks at rest is in smallest-drawing-size.spec.ts.
 * - Every node, arrow and pointer is drawn where today's build draws it (see list-view.ts), so a node that drifts
 *   or an arrow that comes loose part-way through a long walk shows, and so does an arrowhead left painted on a
 *   hidden link or a `curr` or `prev` chevron turned upside down.
 *
 * Then the end state is read in one poll: Replay at `Step M of M`, the values, and the list drawn at rest. The
 * orders of lines and pointer places below follow the C the panel shows; each was read from today's build.
 * Inserting at index 0 runs the insert command's own head branch (lines 2, 4, 8, 9), not prepend's.
 */

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const N = LONG_LIST.length;
const recording = longListRecording();

/** `count` copies of `item`. */
const times = <T>(count: number, item: T): T[] => Array.from({ length: count }, () => item);
/** `0, 1, ..., count - 1`. */
const upTo = (count: number): number[] => Array.from({ length: count }, (_, i) => i);
const at = (curr: number | '-', prev: number | '-' = '-') => `curr@${curr} prev@${prev}`;
const HIDDEN = at('-');

/** One operation on LONG_LIST (named as in long.json), the values after it, and the code line and pointers after each of its steps. */
interface LongRun {
  name: string;
  operation: ListOperation;
  after: number[];
  lines: number[];
  pointers: string[];
  /**
   * The screens on which the node made in step 1 is off screen once that step has ended. It is in view as it appears, but
   * the stage pans to the next step's node as soon as a step ends, and that is the head. v2's page does the same.
   */
  newNodeLeftBehindOn?: ('1440x900' | '390x844')[];
}

/** Delete at `index`: curr appears on the head, then prev and curr take turns moving one node, then the unlink, the free and the reset. */
const deleteRun = (index: number): LongRun => ({
  name: `delete at ${index}`,
  operation: { command: 'delete', args: [index] },
  after: LONG_LIST.filter((_, i) => i !== index),
  lines: [3, ...upTo(index).flatMap(() => [6, 7]), index === 0 ? 12 : 14, 16, 16],
  pointers: [at(0), ...upTo(index).flatMap((i) => [at(i, i), at(i + 1, i)]), ...times(2, index === 0 ? at(0) : at(index, index - 1)), HIDDEN],
});

/** Search for `value`, at `last` (the tail for a value that isn't there): each node is checked, then curr moves on; it doesn't move past the tail. */
const searchRun = (value: number, last: number): LongRun => ({
  name: `search ${value}`,
  operation: { command: 'search', args: [value] },
  after: LONG_LIST,
  lines: [2, ...upTo(last).flatMap(() => [3, 4]), 3, 6],
  pointers: [at(0), ...upTo(last).flatMap((i) => [at(i), at(i + 1)]), at(last), HIDDEN],
});

const RUNS: LongRun[] = [
  {
    name: 'append',
    operation: { command: 'append', args: [40] },
    after: [...LONG_LIST, 40],
    newNodeLeftBehindOn: ['1440x900', '390x844'],
    lines: [2, 8, ...times(N - 1, 10), 13, 13],
    pointers: [HIDDEN, ...upTo(N).map((i) => at(i)), at(N - 1), HIDDEN],
  },
  {
    name: 'prepend',
    operation: { command: 'prepend', args: [1] },
    after: [1, ...LONG_LIST],
    lines: [2, 3, 4, 4],
    pointers: times(4, HIDDEN),
  },
  {
    name: 'insert at 0',
    operation: { command: 'insert', args: [15, 0] },
    after: [15, ...LONG_LIST],
    lines: [2, 4, 8, 9],
    pointers: times(4, HIDDEN),
  },
  {
    name: 'insert in the middle',
    operation: { command: 'insert', args: [15, 10] },
    after: [...LONG_LIST.slice(0, 10), 15, ...LONG_LIST.slice(10)],
    newNodeLeftBehindOn: ['390x844'],
    lines: [2, 13, ...times(9, 16), 19, 20, 20],
    pointers: [HIDDEN, ...upTo(10).map((i) => at(i)), at(9), at(9), HIDDEN],
  },
  {
    name: 'insert at the length',
    operation: { command: 'insert', args: [15, N] },
    after: [...LONG_LIST, 15],
    newNodeLeftBehindOn: ['1440x900', '390x844'],
    lines: [2, 13, ...times(N - 1, 16), 20, 20],
    pointers: [HIDDEN, ...upTo(N).map((i) => at(i)), at(N - 1), HIDDEN],
  },
  deleteRun(0),
  deleteRun(10),
  deleteRun(N - 1),
  searchRun(35, N - 1),
  searchRun(99, N - 1),
];

/** Each part being worked on that is off screen, and each node too small, as `step N: ...`. */
const offScreen = (steps: ListStep[]): string[] => steps.flatMap((one) => workedOnOffScreen(one).map((what) => `step ${one.step}: ${what}`));

const stepped = (ctx: string) => `${ctx}, Back to the start, then Next step to the end`;
const pointerMessage = (ctx: string) =>
  `${stepped(ctx)}: where curr and prev sit after each step (row places from 0, - when hidden); each moves one node per step and both are hidden at the end`;
const faultMessage = (ctx: string) => `${stepped(ctx)}: after every step, every node, arrow and pointer should be drawn where today's build draws it; received everything drawn off that layout`;
const offScreenMessage = (ctx: string) =>
  `${stepped(ctx)}: after every step, the node being worked on (the one curr is under, or a new one) and curr should be wholly on screen inside the stage and clear of its controls (zoom buttons, topic chip), and no node narrower than 24px; received each thing that wasn't`;

const VIEWPORTS = [
  { name: '1440x900 desktop', size: '1440x900' as const, use: { viewport: WIDE }, readoutShown: true },
  { name: '390x844 phone', size: '390x844' as const, use: PHONE, readoutShown: false },
];

test.describe('a 20-node linked list', () => {
  test.describe.configure({ timeout: 120_000 });

  for (const viewport of VIEWPORTS) {
    test.describe(`on a ${viewport.name}`, () => {
      test.use(viewport.use);

      for (const run of RUNS) {
        const ctx = describeListRun(LONG_LIST, run.operation, ` (20 nodes) at ${viewport.size}, 5×`);
        const recorded = recording.runs[run.name];

        test(`${run.name} shows today's code line and drawing after each of its ${run.lines.length} steps, walks the pointers one node at a time, and keeps the node it works on in view`, async ({ page, visualiser }) => {
          expect(recorded?.operation, `e2e/fixtures/list-runs/long.json should hold a recording of "${run.name}" for the operation this test runs`).toEqual(run.operation);
          const steps = await new ListPage(page, visualiser).stepThrough(LONG_LIST, run.operation, run.lines.length, run.after, ctx, { readoutShown: viewport.readoutShown });
          expect(steps.map((one) => one.step), `${stepped(ctx)}: the readout's step after each press, from Step 1 to Step ${run.lines.length}`).toEqual(upTo(run.lines.length).map((i) => i + 1));
          expect(steps.map((one) => one.line), `${stepped(ctx)}: the code line marked after each step (1-based)`).toEqual(run.lines);
          expect(pointerPlaces(steps), pointerMessage(ctx)).toEqual(run.pointers);
          expect(listFaults(steps), faultMessage(ctx)).toEqual([]);
          const leftBehind = run.newNodeLeftBehindOn?.includes(viewport.size) ?? false;
          expect(offScreen(leftBehind ? steps.slice(1) : steps), `${offScreenMessage(ctx)}${leftBehind ? ' (from step 2: the stage has moved on from the node step 1 made)' : ''}`).toEqual([]);
          const expected = recorded.steps.map((shown): [ListShown, string] => [shown, 'as recorded from today’s build in e2e/fixtures/list-runs/long.json']);
          for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
        });
      }
    });
  }
});
