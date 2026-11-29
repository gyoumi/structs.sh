// @vitest-environment jsdom
/**
 * Re-theming keeps a heap's order and items (docs/heap.md, steps 2a and 2c), on the real
 * GraphicalHeap. Only `GraphicalDataStructureFactory.create` is mocked, to hand the session a
 * GraphicalHeap before step 3b wires up the heap topic. Each heap is wrapped to record what it is
 * asked to restore, load and run, and in which theme. Operations run the real engine
 * (challenges.wasm, built by `pnpm run challenges`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import GraphicalDataStructureFactory from '@/visualiser-src/common/GraphicalDataStructureFactory';
import type { HeapState } from '@/visualiser-src/heap-visualiser/util/heapState';
import { canvasMarkup } from '@/test/hashTableVisualiser';
import { setUpHeapWasmEnvironment, show, shownArrangementProblems } from '@/test/heapVisualiser';
import GraphicalHeap from '@/visualiser-src/heap-visualiser/data-structure/GraphicalHeap';
import { canvasThemes } from './canvasThemes';
import { VisualiserSession } from './session';

setUpHeapWasmEnvironment();

afterEach(() => {
  vi.restoreAllMocks();
});

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const LIGHT_ACCENT = canvasThemes.light.accent;
const DARK_ACCENT = canvasThemes.dark.accent;
const OPERATIONS = ['insert', 'pop', 'switchToMin', 'switchToMax'] as const;

type OperationCall = { operation: string; from: HeapState; accent: string };
type Tracked = {
  heap: GraphicalHeap;
  restores: { state: unknown; accent: string }[];
  loads: number[][];
  operations: OperationCall[];
};

let instances: Tracked[] = [];
const latest = () => instances[instances.length - 1];

/** Wraps `heap` so restoreState, load and each operation record their call and the theme accent. */
const track = (heap: GraphicalHeap): GraphicalHeap => {
  const entry: Tracked = { heap, restores: [], loads: [], operations: [] };
  const restore = heap.restoreState.bind(heap);
  heap.restoreState = (state: unknown) => {
    entry.restores.push({ state: copy(state), accent: canvasTheme.accent });
    restore(state);
  };
  const load = heap.load.bind(heap);
  heap.load = (values: number[]) => {
    entry.loads.push([...values]);
    load(values);
  };
  const methods = heap as unknown as Record<string, (...args: unknown[]) => unknown>;
  OPERATIONS.forEach((operation) => {
    const run = methods[operation].bind(heap);
    methods[operation] = (...args: unknown[]) => {
      entry.operations.push({ operation, from: heap.snapshotState(), accent: canvasTheme.accent });
      return run(...args);
    };
  });
  instances.push(entry);
  return heap;
};

/** A session on a real GraphicalHeap holding `state`, drawn in the light theme. */
const attachHeap = (state: HeapState) => {
  instances = [];
  vi.spyOn(GraphicalDataStructureFactory, 'create').mockImplementation(() =>
    track(new GraphicalHeap())
  );
  const session = new VisualiserSession();
  session.attach('Heaps', canvasThemes.light, [], undefined, true);
  latest().heap.loadState(state);
  return session;
};

const stateOf = (entry: Tracked): HeapState => entry.heap.snapshotState();

const TOKENS = ['ink', 'nodeFill', 'accent', 'compare', 'pointer', 'danger', 'onAccent'] as const;

/** Theme tokens the visualiser canvas should show but doesn't, and the other theme's tokens it does. */
const themeProblems = (theme: 'light' | 'dark', drawn: boolean) => {
  const markup = canvasMarkup();
  const otherName = theme === 'light' ? 'dark' : 'light';
  const [want, other] = [canvasThemes[theme], canvasThemes[otherName]];
  const has = (colour: unknown) => markup.includes(String(colour).toLowerCase());
  return [
    ...(['ink', 'nodeFill'] as const)
      .filter((token) => drawn && !has(want[token]))
      .map((token) => `${theme} ${token} ${want[token]} is not used`),
    ...TOKENS.filter((token) => other[token] !== want[token] && has(other[token])).map(
      (token) => `${otherName} ${token} ${other[token]} leaks into the ${theme} drawing`
    ),
  ];
};

const MAX_HEAP: HeapState = { order: 'max', items: [9, 4, 7, 1, 3] };
const MIN_HEAP: HeapState = { order: 'min', items: [1, 3, 7, 4, 9] };

describe('VisualiserSession.retheme() on a heap, idle', () => {
  it.each([
    { label: 'a max-heap', start: MAX_HEAP },
    { label: 'a min-heap', start: MIN_HEAP },
    { label: 'an empty min-heap', start: { order: 'min', items: [] } as HeapState },
  ])('keeps the order and items of $label and redraws them dark', ({ start }) => {
    const session = attachHeap(start);
    const original = latest();
    session.retheme(canvasThemes.dark);
    const rebuilt = latest();
    const what = `idle retheme(dark) on ${show(start)}`;

    expect(rebuilt !== original, `${what} should build a new GraphicalHeap`).toBe(true);
    expect(
      rebuilt.restores,
      `${what}: the rebuilt heap should get restoreState({order, items}) once, in the dark theme; calls were ${show(rebuilt.restores)}`
    ).toEqual([{ state: start, accent: DARK_ACCENT }]);
    expect(
      rebuilt.loads,
      `${what} must not rebuild through load(data), which would lose the order; load calls were ${show(rebuilt.loads)}`
    ).toEqual([]);
    expect(stateOf(rebuilt), `${what}: snapshotState() afterwards`).toEqual(start);
    expect(session.data, `${what}: session.data`).toEqual(start.items);
    expect(session.getSnapshot().lastRun, `${what} must not create a run`).toBe(null);
    expect(shownArrangementProblems(start.items), `${what}: the drawing`).toEqual([]);
    expect(themeProblems('dark', start.items.length > 0), `${what}: canvas colours`).toEqual([]);
    session.dispose();
  });
});

/**
 * Each run's end state is worked by hand from the engine rules (docs/heap.md, 1a): insert sifts up,
 * pop moves the last key to the root and sifts down (left child on a tie), and a switch re-inserts
 * the keys in array order under the new order.
 */
const RUNS: {
  label: string;
  start: HeapState;
  command: (typeof OPERATIONS)[number];
  args: string[];
  end: HeapState;
}[] = [
  {
    label: 'insert 8 into a max-heap',
    start: MAX_HEAP,
    command: 'insert',
    args: ['8'],
    end: { order: 'max', items: [9, 4, 8, 1, 3, 7] },
  },
  {
    label: 'insert 2 into a min-heap',
    start: MIN_HEAP,
    command: 'insert',
    args: ['2'],
    end: { order: 'min', items: [1, 3, 2, 4, 9, 7] },
  },
  {
    label: 'pop a max-heap',
    start: MAX_HEAP,
    command: 'pop',
    args: [],
    end: { order: 'max', items: [7, 4, 3, 1] },
  },
  {
    label: 'pop a min-heap',
    start: MIN_HEAP,
    command: 'pop',
    args: [],
    end: { order: 'min', items: [3, 4, 7, 9] },
  },
  {
    label: 'switch a max-heap to min',
    start: MAX_HEAP,
    command: 'switchToMin',
    args: [],
    end: { order: 'min', items: [1, 3, 7, 9, 4] },
  },
  {
    label: 'switch a min-heap to max',
    start: MIN_HEAP,
    command: 'switchToMax',
    args: [],
    end: { order: 'max', items: [9, 7, 3, 1, 4] },
  },
];

type Run = (typeof RUNS)[number];

const describeRun = (run: Run) => `${run.command}(${run.args.join(', ')}) on ${show(run.start)}`;

/** Starts `run`, pauses it at a step in the middle, and returns the session and that position. */
const pauseMidRun = (run: Run) => {
  const session = attachHeap(run.start);
  expect(session.run(run.command, run.args), `session.run for ${describeRun(run)}`).toBe('');
  const original = latest();
  expect(
    stateOf(original),
    `${describeRun(run)} should end at ${show(run.end)}, got ${show(stateOf(original))}`
  ).toEqual(run.end);
  session.pause();
  const { stepTimes } = session.getSnapshot();
  expect(
    stepTimes.length,
    `${describeRun(run)} should have at least 3 timed steps to pause between; stepTimes ${show(stepTimes)}`
  ).toBeGreaterThanOrEqual(3);
  session.seekToTime(stepTimes[Math.floor(stepTimes.length / 2)]);
  const before = session.getSnapshot();
  expect(before.playback, `${describeRun(run)} paused mid-way`).toBe('paused');
  return { session, original, before };
};

describe('VisualiserSession.retheme() on a heap, mid-run', () => {
  it.each(RUNS)(
    '$label: rebuilds from the pre-run heap, re-runs dark and keeps position',
    (run) => {
      const { session, original, before } = pauseMidRun(run);
      session.retheme(canvasThemes.dark);
      const rebuilt = latest();
      const after = session.getSnapshot();
      const what = `retheme(dark) paused mid-way through ${describeRun(run)}`;

      expect(rebuilt !== original, `${what} should build a new GraphicalHeap`).toBe(true);
      expect(
        rebuilt.restores,
        `${what}: restoreState should get the pre-run heap ${show(run.start)} in the dark theme, not the post-run heap ${show(run.end)}; calls were ${show(rebuilt.restores)}`
      ).toEqual([{ state: run.start, accent: DARK_ACCENT }]);
      expect(
        rebuilt.loads,
        `${what} must not rebuild through load(data), which would lose the order; load calls were ${show(rebuilt.loads)}`
      ).toEqual([]);
      expect(
        rebuilt.operations,
        `${what} should re-run ${run.command} once, from the pre-run heap, in the dark theme; calls were ${show(rebuilt.operations)}`
      ).toEqual([{ operation: run.command, from: run.start, accent: DARK_ACCENT }]);
      expect(stateOf(rebuilt), `${what}: the re-run should end at ${show(run.end)}`).toEqual(
        run.end
      );
      expect(after.lastRun, `${what} keeps the same lastRun`).toEqual(before.lastRun);
      expect(after.duration, `${what} keeps the duration ${before.duration}`).toBe(before.duration);
      expect(after.step, `${what} keeps the step ${before.step}`).toBe(before.step);
      expect(after.progress, `${what} keeps progress ${before.progress}`).toBeCloseTo(
        before.progress,
        6
      );
      expect(after.playback, `${what}: a paused run stays paused`).toBe('paused');
      expect(themeProblems('dark', true), `${what}: canvas colours while paused`).toEqual([]);

      session.finish();
      const done = `finishing after ${what}`;
      expect(stateOf(latest()), `${done}: snapshotState()`).toEqual(run.end);
      expect(session.data, `${done}: session.data`).toEqual(run.end.items);
      expect(shownArrangementProblems(run.end.items), `${done}: the drawing`).toEqual([]);
      expect(themeProblems('dark', true), `${done}: canvas colours`).toEqual([]);
      session.dispose();
    }
  );

  it.each(RUNS.filter((run) => run.command.startsWith('switch')))(
    '$label: a second retheme mid-switch still rebuilds from the same pre-run heap',
    (run) => {
      const { session } = pauseMidRun(run);
      session.retheme(canvasThemes.dark);
      session.retheme(canvasThemes.light);
      const rebuilt = latest();
      const what = `retheme(dark) then retheme(light) mid-way through ${describeRun(run)}`;

      expect(
        rebuilt.restores,
        `${what}: the second rebuild should also get the pre-run heap ${show(run.start)}, in the light theme, not the ${run.end.order}-heap the first re-run ended on; calls were ${show(rebuilt.restores)}`
      ).toEqual([{ state: run.start, accent: LIGHT_ACCENT }]);
      expect(
        rebuilt.operations,
        `${what} should re-run ${run.command} once from ${show(run.start)} in the light theme; calls were ${show(rebuilt.operations)}`
      ).toEqual([{ operation: run.command, from: run.start, accent: LIGHT_ACCENT }]);
      expect(stateOf(rebuilt), `${what} should end in the new order`).toEqual(run.end);
      expect(themeProblems('light', true), `${what}: canvas colours`).toEqual([]);
      session.finish();
      expect(shownArrangementProblems(run.end.items), `${what}, finished: the drawing`).toEqual([]);
      session.dispose();
    }
  );
});

describe('VisualiserSession.retheme() on a heap after a run has finished', () => {
  it.each(RUNS)('$label, finished: keeps the end state, stays complete and redraws dark', (run) => {
    const session = attachHeap(run.start);
    expect(session.run(run.command, run.args), `session.run for ${describeRun(run)}`).toBe('');
    session.finish();
    const before = session.getSnapshot();
    session.retheme(canvasThemes.dark);
    const after = session.getSnapshot();
    const what = `retheme(dark) after ${describeRun(run)} finished`;

    expect(stateOf(latest()), `${what}: snapshotState()`).toEqual(run.end);
    expect(after.playback, `${what}: the run was ${before.playback} and should stay so`).toBe(
      before.playback
    );
    expect(after.progress, `${what} keeps progress ${before.progress}`).toBeCloseTo(
      before.progress,
      6
    );
    expect(shownArrangementProblems(run.end.items), `${what}: the drawing`).toEqual([]);
    expect(themeProblems('dark', true), `${what}: canvas colours`).toEqual([]);
    session.dispose();
  });
});
