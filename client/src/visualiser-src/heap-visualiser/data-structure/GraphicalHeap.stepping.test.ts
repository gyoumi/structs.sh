// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HeapOp, HeapOrder, HeapStep } from '@/Services/challenges/challenges';
import type { RunnerInfo } from '@/visualiser-src/common/AnimationProducer';
import { withFrameClock } from '@/test/hashTableVisualiser';
import { boxText, show } from '@/test/heapScene';
import {
  CASES,
  HOLD_STEPS,
  caseFor,
  ins,
  POP,
  REBUILD,
  setUpHeapWasmEnvironment,
  stopsFor,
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
  walkProblems,
} from '@/test/heapStops';
import HeapAnimationProducer from '../animation-producer/HeapAnimationProducer';
import { stepFocus } from '../util/layout';
import GraphicalHeap from './GraphicalHeap';

/**
 * GraphicalHeap's step player against docs/heap.md step 2c, with the real challenges.wasm:
 * stepForwards()/stepBackwards() through every stop with the drawing checked at each, what each
 * step publishes (focus, counts), the 400 ms hold for steps that draw nothing, which of 2b's
 * drawing methods each step uses, and operations one after another from the 7-key opening heap.
 * Needs `pnpm run challenges` first.
 */

setUpHeapWasmEnvironment();

afterEach(() => vi.restoreAllMocks());

const timedSteps = (producer: HeapAnimationProducer): RunnerInfo[] =>
  producer.allRunners.filter((info) => info.isTimestamped);

const longest = (info: RunnerInfo | undefined) =>
  info ? Math.max(0, ...info.runners.map((r) => r.duration())) : NaN;

/** Cases walked with stepForwards()/stepBackwards(): every kind of step, in both orders. */
const WALKED = (['max', 'min'] as const).flatMap((order) => {
  const rebuildOrder = order === 'max' ? 'min' : 'max';
  return [
    caseFor(order, 'insert', 'sifts to the root'),
    caseFor(order, 'insert', 'opening 7 keys'),
    caseFor(order, 'insert', 'full heap'),
    caseFor(order, 'pop', 'opening 7 keys'),
    caseFor(order, 'pop', '15 keys'),
    caseFor(order, 'pop', 'tie picks left'),
    caseFor(order, 'pop', 'one key'),
    caseFor(order, 'pop', 'empty heap'),
    caseFor(rebuildOrder, 'rebuild', '5 keys'),
    caseFor(rebuildOrder, 'rebuild', 'one key'),
    caseFor(rebuildOrder, 'rebuild', 'empty heap'),
  ];
});

describe('stepping forward and back', () => {
  it.each(WALKED)(
    '$name: each stepForwards() stops at the next step with the drawing right, and stepBackwards() returns through each',
    (c) => {
      withFrameClock(() => {
        const { producer, stops } = runCase(c);
        const controller = playPaused(producer);
        expect(
          walkProblems(controller, c.start, stops),
          `${c.name} (${c.sig}): from time 0, one stepForwards() per engine step, then stepBackwards() to 0; the tree, the bars and the lit keys at each stop; stepTimes ${show(controller.stepTimes)}`
        ).toEqual([]);
      });
    }
  );
});

describe('what each step publishes', () => {
  it.each(CASES)('$name: focus is stepFocus(keys after the step, the indices it works on)', (c) => {
    const { producer, stops } = runCase(c);
    const timed = timedSteps(producer);
    expect(
      timed.length,
      `${c.name}: want one timestamped sequence in producer.allRunners per engine step (${stops.length}), got ${timed.length}`
    ).toBe(stops.length);
    const problems = stops.flatMap((stop) => {
      const want = stepFocus(stop.focus.count, stop.focus.indices);
      const got = timed[stop.index]?.focus;
      return boxText(got) === boxText(want)
        ? []
        : [
            `step ${stop.index} ${show(stop.step)}: focus ${boxText(got)}, want stepFocus(${stop.focus.count}, ${show(stop.focus.indices)}) = ${boxText(want)}`,
          ];
    });
    expect(problems, `${c.name}: allRunners[i].focus for each engine step i`).toEqual([]);
  });

  it.each(CASES)(
    '$name: counters are running { comparisons, swaps } and counter is the comparisons',
    (c) => {
      const { producer, stops } = runCase(c);
      const timed = timedSteps(producer);
      const problems = stops.flatMap((stop) => {
        const info = timed[stop.index];
        const issues = [
          show(info?.counters) === show(stop.counters)
            ? ''
            : `counters ${show(info?.counters)}, want exactly ${show(stop.counters)}`,
          info?.counter === stop.counters.comparisons
            ? ''
            : `counter ${show(info?.counter)}, want ${stop.counters.comparisons}`,
        ].filter(Boolean);
        return issues.length ? [`step ${stop.index} ${show(stop.step)}: ${issues.join('; ')}`] : [];
      });
      expect(
        problems,
        `${c.name}: allRunners[i].counters and .counter after engine step i`
      ).toEqual([]);
    }
  );
});

describe('steps that draw nothing hold for 400 ms', () => {
  it.each(CASES)(
    '$name: every step lasts at least 400 ms, and heapFull, empty and rebuilt exactly 400 ms',
    (c) => {
      const { producer, stops } = runCase(c);
      const timed = timedSteps(producer);
      const problems = stops.flatMap((stop) => {
        const ms = longest(timed[stop.index]);
        const hold = HOLD_STEPS.includes(stop.step.kind);
        if (hold && ms !== 400)
          return [
            `step ${stop.index} ${show(stop.step)}: longest runner ${ms} ms, want the 400 ms hold`,
          ];
        if (!(ms >= 400))
          return [
            `step ${stop.index} ${show(stop.step)}: longest runner ${ms} ms, want at least 400 ms so its code line can be read`,
          ];
        return [];
      });
      expect(problems, `${c.name} (${c.sig}): the longest runner of each step`).toEqual([]);
    }
  );

  it.each([
    { c: caseFor('max', 'insert', 'full heap'), kind: 'heapFull', line: 3 },
    { c: caseFor('min', 'insert', 'full heap'), kind: 'heapFull', line: 3 },
    { c: caseFor('max', 'pop', 'empty heap'), kind: 'empty', line: 3 },
    { c: caseFor('min', 'pop', 'empty heap'), kind: 'empty', line: 3 },
  ])(
    '$c.name: the one $kind step holds on line $line and leaves the heap as it was',
    ({ c, kind, line }) => {
      withFrameClock(() => {
        const { heap, producer } = runCase(c);
        const controller = playPaused(producer);
        const what = `${c.name}: the one ${kind} step`;
        expect(controller.stepTimes.length, `${what}: want 1 stop`).toBe(1);
        expect(stateOf(heap), `${what}: the heap is unchanged`).toEqual({
          order: c.order,
          items: c.start,
        });
        seekTo(controller, controller.stepTimes[0]);
        expect(controller.currentLine, `${what}: want C line ${line}`).toBe(line);
        expect(
          longest(timedSteps(producer)[0]),
          `${what}: its longest runner should be the 400 ms hold`
        ).toBe(400);
        expect(
          restingShownProblems(c.start),
          `${what}: the drawing at its stop should be the start ${show(c.start)} at rest`
        ).toEqual([]);
      });
    }
  );
});

const DRAWING_METHODS = [
  'appendKey',
  'swapKeys',
  'moveLastToRoot',
  'removeOnlyKey',
  'clearForRebuild',
] as const;
type DrawingMethod = (typeof DRAWING_METHODS)[number];

const callText = (name: DrawingMethod, args: unknown[]) => {
  if (name === 'appendKey') return `appendKey(${show(args[1])})`;
  if (name === 'swapKeys') {
    const [a, b] = [Number(args[1]), Number(args[2])].sort((x, y) => x - y);
    return `swapKeys(${a}, ${b})`;
  }
  return `${name}()`;
};

/** Records the outermost calls to 2b's drawing methods, by the step (allRunners index) being built. */
const recordDrawingCalls = () => {
  const calls: { step: number; call: string }[] = [];
  let depth = 0;
  DRAWING_METHODS.forEach((name) => {
    const proto = HeapAnimationProducer.prototype as unknown as Record<
      DrawingMethod,
      (...args: unknown[]) => unknown
    >;
    const original = proto[name];
    vi.spyOn(proto, name).mockImplementation(function record(
      this: HeapAnimationProducer,
      ...args: unknown[]
    ) {
      if (depth === 0) calls.push({ step: this.allRunners.length, call: callText(name, args) });
      depth += 1;
      try {
        return original.apply(this, args);
      } finally {
        depth -= 1;
      }
    });
  });
  return calls;
};

/** The drawing method docs/heap.md 2c maps each step to, if any. */
const wantCalls = (step: HeapStep, start: readonly number[]): string[][] => {
  switch (step.kind) {
    case 'append':
      return [[`appendKey(${step.key})`]];
    case 'swap': {
      const [a, b] = [step.parent, step.child].sort((x, y) => x - y);
      return [[`swapKeys(${a}, ${b})`]];
    }
    case 'moveLastToRoot':
      return [['moveLastToRoot()']];
    case 'poppedLast':
      return [['removeOnlyKey()']];
    case 'startRebuild':
      return start.length === 0 ? [[], ['clearForRebuild()']] : [['clearForRebuild()']];
    default:
      return [[]];
  }
};

describe("each step animates with 2b's drawing methods", () => {
  it.each(CASES)(
    '$name: append → appendKey, swap → swapKeys, moveLastToRoot → moveLastToRoot, poppedLast → removeOnlyKey, startRebuild → clearForRebuild, other steps none',
    (c) => {
      const heap = new GraphicalHeap();
      heap.loadState({ order: c.fromOrder, items: [...c.start] });
      const calls = recordDrawingCalls();
      const producer =
        c.op.kind === 'insert'
          ? heap.insert(c.op.key)
          : c.op.kind === 'pop'
            ? heap.pop()
            : heap.rebuild(c.order);
      const { steps } = wasmHeapRun(c.order, c.start, c.op);
      expect(
        timedSteps(producer).length,
        `${c.name}: want one timestamped sequence per engine step (${steps.length})`
      ).toBe(steps.length);
      const problems = steps.flatMap((step, i) => {
        const got = calls.filter((call) => call.step === i).map((call) => call.call);
        const options = wantCalls(step, c.start);
        return options.some((want) => show(want) === show(got))
          ? []
          : [
              `step ${i} ${show(step)}: called ${show(got)}, want ${options.map((o) => show(o)).join(' or ')}`,
            ];
      });
      expect(
        problems,
        `${c.name}: 2b's HeapAnimationProducer drawing methods called while building each step (highlightKey not counted)`
      ).toEqual([]);
    }
  );
});

type Op = { command: string; args: string[]; op: HeapOp; order: (o: HeapOrder) => HeapOrder };
const OPS: Op[] = [
  { command: 'insert', args: ['50'], op: ins(50), order: (o) => o },
  { command: 'pop', args: [], op: POP, order: (o) => o },
  { command: 'switchToMin', args: [], op: REBUILD, order: () => 'min' },
  { command: 'insert', args: ['5'], op: ins(5), order: (o) => o },
  { command: 'pop', args: [], op: POP, order: (o) => o },
  { command: 'switchToMax', args: [], op: REBUILD, order: () => 'max' },
  { command: 'pop', args: [], op: POP, order: (o) => o },
];

describe('operations one after another from the 7-key opening heap', () => {
  it.each([1, 2, 3])(
    'generate() (run %i), then insert, pop, switchToMin, insert, pop, switchToMax, pop through doOperation',
    () => {
      withFrameClock(() => {
        const { controller, heap } = heapController();
        controller.generateDataStructure();
        const opening = stateOf(heap());
        expect(
          { order: opening.order, count: opening.items.length },
          `generateDataStructure(): want a 7-key max-heap, got ${show(opening)}`
        ).toEqual({ order: 'max', count: 7 });
        expect(
          restingShownProblems(opening.items),
          `generateDataStructure() gave ${show(opening)}: the drawing at rest`
        ).toEqual([]);
        let story = `generate() gave ${show(opening)}`;
        OPS.forEach(({ command, args, op, order }) => {
          const before = stateOf(heap());
          const after = order(before.order);
          const wasm = wasmHeapRun(after, before.items, op);
          story = `${story}, then ${command}(${args.join(', ')})`;
          expect(
            controller.doOperation(command, () => {}, ...args),
            `${story} should succeed (return '')`
          ).toBe('');
          controller.pause();
          seekTo(controller, 0);
          expect(
            restingShownProblems(before.items),
            `${story}, at time 0: the heap before it, ${show(before.items)}, at rest`
          ).toEqual([]);
          expect(
            stopProblems(controller, stopsFor(op.kind, before.items, wasm.steps)),
            `${story}: at each stop`
          ).toEqual([]);
          controller.finish();
          vi.advanceTimersByTime(50);
          expect(stateOf(heap()), `${story}: order and data after it`).toEqual({
            order: after,
            items: wasm.items,
          });
          expect(
            restingShownProblems(wasm.items),
            `${story}, after finish(): the engine's ${show(wasm.items)} at rest`
          ).toEqual([]);
        });
      });
    }
  );
});
