// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetCanvases, withFrameClock } from '@/test/hashTableVisualiser';
import { show } from '@/test/heapScene';
import {
  CASES,
  REBUILD,
  type NamedCase,
  caseFor,
  setUpHeapWasmEnvironment,
  sigOf,
  wasmHeapRun,
} from '@/test/heapRun';
import {
  heapController,
  playPaused,
  restingShownProblems,
  runCase,
  seekTo,
  stateOf,
  stopProblems,
} from '@/test/heapStops';
import HeapAnimationProducer from '../animation-producer/HeapAnimationProducer';
import { insertCodeSnippet, popCodeSnippet, rebuildCodeSnippet } from '../util/codeSnippets';

/**
 * GraphicalHeap's insert, pop and rebuild, in both orders, played through VisualiserController
 * with the real challenges.wasm (docs/heap.md step 2c) and checked at every stop: the C line, the
 * running counts, the tree and the bars, and which keys are lit in which tone. Stepping with
 * stepForwards()/stepBackwards(), focus and holds are in GraphicalHeap.stepping.test.ts.
 * Needs `pnpm run challenges` first.
 */

setUpHeapWasmEnvironment();

afterEach(() => vi.restoreAllMocks());

const SNIPPET = { insert: insertCodeSnippet, pop: popCodeSnippet, rebuild: rebuildCodeSnippet };

/** Runs the case, first checking the hand-worked step signature still matches the engine. */
const runChecked = (c: NamedCase) => {
  const run = runCase(c);
  expect(
    sigOf(run.wasm.steps),
    `test fixture check: the engine's steps for ${c.name} (see test/heapRun.ts for the letters)`
  ).toBe(c.sig);
  return run;
};

describe.each(CASES)('$name', (c) => {
  it('updates order and data to the engine result, shows the C function and plays one stop per engine step', () => {
    const { heap, wasm, producer } = runChecked(c);
    expect(
      producer instanceof HeapAnimationProducer,
      `${c.name}: the call should return a HeapAnimationProducer, got ${producer?.constructor?.name}`
    ).toBe(true);
    expect(
      stateOf(heap),
      `${c.name}: heap.order and heap.data straight after the call should be the engine's result`
    ).toEqual({ order: c.order, items: wasm.items });
    expect(
      producer.code,
      `${c.name}: producer.code should be the ${c.op.kind} C function for a ${c.order}-heap`
    ).toBe(SNIPPET[c.op.kind](c.order));
    const controller = playPaused(producer);
    expect(
      controller.stepTimes.length,
      `${c.name}: want one stop (stepTimes entry) per engine step ${c.sig} (${wasm.steps.length}); stepTimes ${show(controller.stepTimes)}`
    ).toBe(wasm.steps.length);
    expect(
      controller.code,
      `${c.name}: the controller's code panel should show the ${c.op.kind} C function for a ${c.order}-heap`
    ).toBe(SNIPPET[c.op.kind](c.order));
    const end = controller.countersAt(controller.duration);
    expect(end, `${c.name}: countersAt(duration) should be the engine's totals exactly`).toEqual({
      comparisons: wasm.comparisons,
      swaps: wasm.swaps,
    });
    expect(
      controller.counterAt(controller.duration),
      `${c.name}: counterAt(duration) should be the engine's ${wasm.comparisons} comparisons`
    ).toBe(wasm.comparisons);
  });

  it('at each stop: its C line, the running counts, the tree and bars, and the lit keys and tones', () => {
    withFrameClock(() => {
      const { producer, stops } = runChecked(c);
      const controller = playPaused(producer);
      expect(
        stopProblems(controller, stops),
        `${c.name} (${c.sig}): seeking to each controller.stepTimes[i], what is shown for engine step i`
      ).toEqual([]);
    });
  });

  it('finish() shows the engine result at rest, and seekTime(0) shows the start at rest again', () => {
    withFrameClock(() => {
      const { wasm, producer } = runChecked(c);
      const controller = playPaused(producer);
      controller.finish();
      vi.advanceTimersByTime(50);
      expect(
        restingShownProblems(wasm.items),
        `${c.name}: after finish() the tree and bars should show the engine's ${show(wasm.items)}, all at rest`
      ).toEqual([]);
      seekTo(controller, 0);
      expect(
        restingShownProblems(c.start),
        `${c.name}: after finish() then seekTime(0) the tree and bars should show the start ${show(c.start)}, all at rest`
      ).toEqual([]);
    });
  });
});

const finalLine = (c: NamedCase) => {
  resetCanvases();
  return runCase(c).producer.allRunners.at(-1)?.line;
};

it.each(['max', 'min'] as const)(
  '%s-heap: different outcomes end on different C lines',
  (order) => {
    const inserts = ['settles at once', 'sifts to the root', 'full heap'].map((l) =>
      finalLine(caseFor(order, 'insert', l))
    );
    const pops = ['empty heap', 'one key', 'two-child sift down'].map((l) =>
      finalLine(caseFor(order, 'pop', l))
    );
    expect(
      inserts,
      `${order} insert: the last step's line for settling after a compare that didn't swap (13, break;), after swapping to the root (16, the loop's closing brace) and into a full heap (3, return;)`
    ).toEqual([13, 16, 3]);
    expect(
      pops,
      `${order} pop: the last step's line for an empty heap (3, return -1;), the only key (8, return root; in the size check) and a sift down (25, return root;)`
    ).toEqual([3, 8, 25]);
  }
);

describe('VisualiserController.doOperation on a GraphicalHeap', () => {
  it.each([
    { command: 'switchToMin', from: 'max', to: 'min', start: [90, 70, 80, 20, 60] },
    { command: 'switchToMax', from: 'min', to: 'max', start: [9, 29, 19, 79, 39] },
  ] as const)(
    "doOperation('$command') rebuilds a $from-heap into a $to-heap",
    ({ command, from, to, start }) => {
      withFrameClock(() => {
        const { controller, heap } = heapController();
        heap().loadState({ order: from, items: [...start] });
        const wasm = wasmHeapRun(to, start, REBUILD);
        const what = `doOperation('${command}') on the ${from}-heap ${show(start)}`;
        expect(
          controller.doOperation(command, () => {}),
          `${what} should succeed (return '')`
        ).toBe('');
        controller.pause();
        expect(stateOf(heap()), `${what}: order and data`).toEqual({
          order: to,
          items: wasm.items,
        });
        expect(controller.code, `${what}: the code panel shows the ${to} rebuild`).toBe(
          rebuildCodeSnippet(to)
        );
        expect(
          controller.stepTimes.length,
          `${what}: want one stop per engine step (${wasm.steps.length})`
        ).toBe(wasm.steps.length);
        controller.finish();
        vi.advanceTimersByTime(50);
        expect(
          restingShownProblems(wasm.items),
          `${what}: after finish(), the engine's ${show(wasm.items)} at rest`
        ).toEqual([]);
        seekTo(controller, 0);
        expect(
          restingShownProblems(start),
          `${what}: after seekTime(0), the start ${show(start)} at rest`
        ).toEqual([]);
      });
    }
  );

  it.each([
    { args: ['42'], want: { kind: 'insert', key: 42 } },
    { args: [], want: { kind: 'pop' } },
  ] as const)("doOperation with $args runs the engine's step log", ({ args, want }) => {
    withFrameClock(() => {
      const { controller, heap } = heapController();
      const start = [70, 50, 60, 10, 40, 30, 20];
      heap().loadState({ order: 'max', items: [...start] });
      const command = want.kind;
      const wasm = wasmHeapRun('max', start, want);
      const what = `doOperation('${command}', ${show(args)}) on the max-heap ${show(start)}`;
      expect(
        controller.doOperation(command, () => {}, ...args),
        `${what} should succeed (return '')`
      ).toBe('');
      controller.pause();
      expect(heap().data, `${what}: heap.data should be the engine's result`).toEqual(wasm.items);
      expect(
        controller.stepTimes.length,
        `${what}: want one stop per engine step (${wasm.steps.length})`
      ).toBe(wasm.steps.length);
      controller.finish();
      vi.advanceTimersByTime(50);
      expect(restingShownProblems(wasm.items), `${what}: after finish()`).toEqual([]);
    });
  });
});
