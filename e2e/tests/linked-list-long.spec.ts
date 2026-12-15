import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import type { ListStep } from '../support/list-drawing';
import { describeListRun, listFaults, ListPage, LONG_LIST, pointerPlaces, type ListOperation } from '../support/list-runs';

/**
 * Every operation on a 20-node list, longer than New ever draws, stepped one Next step at a time from the start
 * at 5×, on a 1440x900 desktop and a 390x844 phone. After every step:
 *
 * - `curr` and `prev` sit where the walk has got to: each moves one node per step, and both are hidden once the
 *   operation ends. Pinned as `curr@<place> prev@<place>`, row places counted from 0 at the head, `-` when hidden.
 * - The work is on screen: the node `curr` and `prev` sit under, the pointers themselves, and any node lit in the
 *   accent colour (the node being added, found, or about to be deleted) are wholly inside the stage and the window.
 * - Every node, arrow and pointer is drawn where today's build draws it (see list-view.ts), so a node that drifts
 *   or an arrow that comes loose part-way through a long walk shows.
 *
 * On the desktop the code line after every step is pinned too. The orders of lines and pointer places below
 * follow the C the panel shows; each was read from today's build.
 */

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const N = LONG_LIST.length;

/** `count` copies of `item`. */
const times = <T>(count: number, item: T): T[] => Array.from({ length: count }, () => item);
/** `0, 1, ..., count - 1`. */
const upTo = (count: number): number[] => Array.from({ length: count }, (_, i) => i);
const at = (curr: number | '-', prev: number | '-' = '-') => `curr@${curr} prev@${prev}`;
const HIDDEN = at('-');

/** One operation on LONG_LIST, the values after it, and the code line and pointers after each of its steps. */
interface LongRun {
  name: string;
  operation: ListOperation;
  after: number[];
  lines: number[];
  pointers: string[];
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
    name: 'insert in the middle',
    operation: { command: 'insert', args: [15, 10] },
    after: [...LONG_LIST.slice(0, 10), 15, ...LONG_LIST.slice(10)],
    lines: [2, 13, ...times(9, 16), 19, 20, 20],
    pointers: [HIDDEN, ...upTo(10).map((i) => at(i)), at(9), at(9), HIDDEN],
  },
  {
    name: 'insert at the length',
    operation: { command: 'insert', args: [15, N] },
    after: [...LONG_LIST, 15],
    lines: [2, 13, ...times(N - 1, 16), 20, 20],
    pointers: [HIDDEN, ...upTo(N).map((i) => at(i)), at(N - 1), HIDDEN],
  },
  deleteRun(0),
  deleteRun(10),
  deleteRun(N - 1),
  searchRun(35, N - 1),
  searchRun(99, N - 1),
];

/** Each thing a step worked on that was off screen, as `step N: ...`. */
const offScreen = (steps: ListStep[]): string[] => steps.flatMap((one) => one.offScreen.map((what) => `step ${one.step}: ${what}`));

const pointerMessage = (ctx: string) =>
  `${ctx}, Back to the start, then Next step to the end: where curr and prev sit after each step (row places from 0, - when hidden); each moves one node per step and both are hidden at the end`;
const faultMessage = (ctx: string) =>
  `${ctx}, Back to the start, then Next step to the end: after every step, every node, arrow and pointer should be drawn where today's build draws it; received everything drawn off that layout`;
const offScreenMessage = (ctx: string) =>
  `${ctx}, Back to the start, then Next step to the end: after every step, the node curr and prev sit under, the pointers, and any node lit in the accent colour should be wholly on screen inside the stage; received each one that wasn't`;

test.describe('a 20-node linked list', () => {
  test.describe.configure({ timeout: 120_000 });

  test.describe('on a 1440x900 desktop', () => {
    test.use({ viewport: WIDE });

    for (const run of RUNS) {
      const ctx = describeListRun(LONG_LIST, run.operation, ' (20 nodes) at 1440x900, 5×');

      test(`${run.name} marks today's code line after each of its ${run.lines.length} steps, walks the pointers one node at a time, and keeps the work on screen`, async ({ page, visualiser }) => {
        const steps = await new ListPage(page, visualiser).stepThrough(LONG_LIST, run.operation, run.lines.length, run.after, ctx);
        expect(steps.map((one) => one.line), `${ctx}, Back to the start, then Next step to the end: the code line marked after each step (1-based)`).toEqual(run.lines);
        expect(pointerPlaces(steps), pointerMessage(ctx)).toEqual(run.pointers);
        expect(listFaults(steps), faultMessage(ctx)).toEqual([]);
        expect(offScreen(steps), offScreenMessage(ctx)).toEqual([]);
      });
    }
  });

  test.describe('on a 390x844 phone', () => {
    test.use(PHONE);

    for (const run of RUNS) {
      const ctx = describeListRun(LONG_LIST, run.operation, ' (20 nodes) at 390x844, 5×');

      test(`${run.name} keeps the work on screen at every one of its ${run.lines.length} steps`, async ({ page, visualiser }) => {
        const list = new ListPage(page, visualiser);
        await list.open(LONG_LIST);
        await list.run(run.operation, ctx);
        await visualiser.transport.rewind();
        const steps = await list.drawing.stepToTheEnd(`${ctx}, Back to the start, then Next step to the end`);
        expect(steps, `${ctx}, Back to the start, then Next step to the end: one entry per step the run took`).toHaveLength(run.lines.length);
        expect(pointerPlaces(steps), pointerMessage(ctx)).toEqual(run.pointers);
        expect(listFaults(steps), faultMessage(ctx)).toEqual([]);
        expect(offScreen(steps), offScreenMessage(ctx)).toEqual([]);
        await expect
          .poll(async () => ({ button: (await visualiser.transport.playButton())?.name, values: await visualiser.values() }), {
            message: `${ctx}, stepped to the last step: Replay should be offered and the values should be the list after the operation`,
          })
          .toEqual({ button: 'Replay', values: run.after });
      });
    }
  });
});
