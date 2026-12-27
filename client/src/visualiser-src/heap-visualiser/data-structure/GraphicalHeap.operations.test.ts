// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { withFrameClock } from '@/test/hashTableVisualiser';
import { HEAP_CODE } from '@/test/heapCode';
import { CASES, type NamedCase, caseFor, sigOf } from '@/test/heapRun';
import { setUpHeapEnvironment, show } from '@/test/heapScene';
import { restingShownProblems, runCase, stateOf, stopProblems } from '@/test/heapStops';
import { playPaused, seekTo, settle } from '@/test/heapTimeline';

setUpHeapEnvironment();

afterEach(() => vi.restoreAllMocks());

const runCheckingSig = (c: NamedCase) => {
  const run = runCase(c);
  expect(
    sigOf(run.want.events),
    `test fixture check: test/heapModel.ts's steps for ${c.name} (see test/heapRun.ts for the letters)`
  ).toBe(c.sig);
  return run;
};

describe.each(CASES)('$name', (c) => {
  it('updates order and data to the right heap, shows the C function and plays one stop per step', () => {
    const { heap, want, producer } = runCheckingSig(c);
    expect(stateOf(heap), `${c.name}: heap.order and heap.data straight after the call`).toEqual({
      order: c.order,
      items: want.items,
    });
    const controller = playPaused(producer);
    expect(
      controller.stepTimes.length,
      `${c.name}: want one stop (stepTimes entry) per step ${c.sig} (${want.events.length}); stepTimes ${show(controller.stepTimes)}`
    ).toBe(want.events.length);
    expect(
      controller.code,
      `${c.name}: the controller's code panel should show the ${c.op.kind} C function for a ${c.order}-heap`
    ).toBe(HEAP_CODE[c.order][c.op.kind]);
    const end = controller.countersAt(controller.duration);
    expect(
      end,
      `${c.name}: countersAt(duration) should be exactly the comparisons and swaps made`
    ).toEqual({
      comparisons: want.comparisons,
      swaps: want.swaps,
    });
    expect(
      controller.counterAt(controller.duration),
      `${c.name}: counterAt(duration) should be the ${want.comparisons} comparisons`
    ).toBe(want.comparisons);
  });

  it('at each stop: its C line, the running counts, the tree and bars, and the lit keys and tones', () => {
    withFrameClock(() => {
      const { producer, stops } = runCheckingSig(c);
      const controller = playPaused(producer);
      expect(
        stopProblems(controller, stops),
        `${c.name} (${c.sig}): seeking to each controller.stepTimes[i], what is shown for step i`
      ).toEqual([]);
    });
  });

  it('finish() shows the result at rest, and seekTime(0) shows the start at rest again', () => {
    withFrameClock(() => {
      const { want, producer } = runCheckingSig(c);
      const controller = playPaused(producer);
      controller.finish();
      settle();
      expect(
        restingShownProblems(want.items),
        `${c.name}: after finish() the tree and bars should show ${show(want.items)}, all at rest`
      ).toEqual([]);
      seekTo(controller, 0);
      expect(
        restingShownProblems(c.start),
        `${c.name}: after finish() then seekTime(0) the tree and bars should show the start ${show(c.start)}, all at rest`
      ).toEqual([]);
    });
  });
});

const SIFT_UP_ENDS = (['max', 'min'] as const).flatMap((order) => [
  { c: caseFor(order, 'insert', 'into an empty heap'), want: [7] },
  { c: caseFor(order, 'insert', 'sifts to the root'), want: [7] },
  { c: caseFor(order, 'insert', 'settles at once'), want: [13] },
  { c: caseFor(order, 'insert', 'sifts part way'), want: [13] },
  { c: caseFor(order, 'rebuild', 'one key'), want: [11] },
  { c: caseFor(order, 'rebuild', '5 keys'), want: [11, 11, 17, 11, 17] },
]);

describe('the step that ends a sift-up highlights the line that ends the loop', () => {
  it.each(SIFT_UP_ENDS)('$c.name ($c.sig): lines $want', ({ c, want }) => {
    withFrameClock(() => {
      const { want: answer, producer } = runCheckingSig(c);
      const controller = playPaused(producer);
      const code = controller.code.split('\n');
      const withText = (line: number | null | undefined) =>
        `${line} "${line == null ? '' : code[line - 1]?.trim()}"`;
      const endKind = c.op.kind === 'insert' ? 'settled' : 'reinserted';
      const got = answer.events.flatMap((step, i) => {
        if (step.kind !== endKind) return [];
        seekTo(controller, controller.stepTimes[i]);
        return [withText(controller.currentLine)];
      });
      expect(
        got,
        `${c.name} (${c.sig}): controller.currentLine at each ${endKind} step, in order. Want "while (i > 0) {" when the key reached the root or had no comparison, and "break;" after a comparison that didn't swap`
      ).toEqual(want.map(withText));
    });
  });
});
