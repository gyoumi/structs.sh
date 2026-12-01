// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HeapOp, HeapOrder, HeapStep } from '@/Services/challenges/challenges';
import type { RunnerInfo } from '@/visualiser-src/common/AnimationProducer';
import { withFrameClock } from '@/test/hashTableVisualiser';
import { boxText, show } from '@/test/heapScene';
import {
  CASES,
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
  heapHolding,
  restingShownProblems,
  runCase,
  runOn,
  stateOf,
  stopProblems,
  walkProblems,
} from '@/test/heapStops';
import { playPaused, seekTo, settle } from '@/test/heapTimeline';
import HeapAnimationProducer from '../animation-producer/HeapAnimationProducer';
import { stepFocus } from '../util/layout';

setUpHeapWasmEnvironment();

afterEach(() => vi.restoreAllMocks());

const timedSteps = (producer: HeapAnimationProducer): RunnerInfo[] =>
  producer.allRunners.filter((info) => info.isTimestamped);

const longestRunnerMs = (info: RunnerInfo | undefined) =>
  info ? Math.max(0, ...info.runners.map((r) => r.duration())) : NaN;

const WALKED_EVERY_STEP_KIND = (['max', 'min'] as const).flatMap((order) => {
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
  it.each(WALKED_EVERY_STEP_KIND)(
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

describe('the focus each step publishes', () => {
  it.each(CASES)('$name: focus is stepFocus(keys after the step, the indices it works on)', (c) => {
    const { producer, stops } = runCase(c);
    const timed = timedSteps(producer);
    expect(
      timed.length,
      `${c.name}: want one timestamped sequence in producer.allRunners per engine step (${stops.length}), got ${timed.length}`
    ).toBe(stops.length);
    const problems = stops.flatMap((stop) => {
      const { count, indices } = stop.stepFocusArgs;
      const want = stepFocus(count, indices);
      const got = timed[stop.index]?.focus;
      return boxText(got) === boxText(want)
        ? []
        : [
            `step ${stop.index} ${show(stop.step)}: focus ${boxText(got)}, want stepFocus(${count}, ${show(indices)}) = ${boxText(want)}`,
          ];
    });
    expect(problems, `${c.name}: allRunners[i].focus for each engine step i`).toEqual([]);
  });
});

describe('every step lasts long enough to read its code line', () => {
  it.each(CASES)('$name: every step lasts at least 400 ms', (c) => {
    const { producer, stops } = runCase(c);
    const timed = timedSteps(producer);
    const problems = stops.flatMap((stop) => {
      const ms = longestRunnerMs(timed[stop.index]);
      return ms >= 400 ? [] : [`step ${stop.index} ${show(stop.step)}: longest runner ${ms} ms`];
    });
    expect(
      problems,
      `${c.name} (${c.sig}): steps shorter than 400 ms, so their code line can't be read`
    ).toEqual([]);
  });
});

const DRAWS_NOTHING = [
  ...(['max', 'min'] as const).flatMap((order) => {
    const rebuildTo = order === 'max' ? 'min' : 'max';
    return [
      { c: caseFor(order, 'insert', 'full heap'), kind: 'heapFull' },
      { c: caseFor(order, 'pop', 'empty heap'), kind: 'empty' },
      { c: caseFor(order, 'pop', 'two keys'), kind: 'settled' },
      { c: caseFor(rebuildTo, 'rebuild', 'empty heap'), kind: 'startRebuild' },
    ];
  }),
  ...CASES.filter((c) => c.op.kind === 'rebuild').map((c) => ({ c, kind: 'rebuilt' })),
];

describe('a step that draws nothing holds for exactly 400 ms', () => {
  it.each(DRAWS_NOTHING)('$c.name ($c.sig): the $kind step', ({ c, kind }) => {
    const { producer, wasm } = runCase(c);
    const index = wasm.steps.findIndex((step) => step.kind === kind);
    expect(index, `${c.name}: the engine's steps ${c.sig} should include ${kind}`).not.toBe(-1);
    const ms = longestRunnerMs(timedSteps(producer)[index]);
    expect(
      ms,
      `${c.name} (${c.sig}): step ${index} ${show(wasm.steps[index])} lights and moves nothing, so its longest runner should be the 400 ms hold, got ${ms} ms`
    ).toBe(400);
  });
});

const DRAWING_METHODS = [
  'appendKey',
  'swapKeys',
  'replaceRootWithLast',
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

const recordOutermostDrawingCallsByStep = () => {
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

const wantCalls = (step: HeapStep, start: readonly number[]): string[][] => {
  switch (step.kind) {
    case 'append':
      return [[`appendKey(${step.key})`]];
    case 'swap': {
      const [a, b] = [step.parent, step.child].sort((x, y) => x - y);
      return [[`swapKeys(${a}, ${b})`]];
    }
    case 'moveLastToRoot':
      return [['replaceRootWithLast()']];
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
    '$name: append → appendKey, swap → swapKeys, moveLastToRoot → replaceRootWithLast, poppedLast → removeOnlyKey, startRebuild → clearForRebuild, other steps none',
    (c) => {
      const heap = heapHolding(c);
      const calls = recordOutermostDrawingCallsByStep();
      const producer = runOn(heap, c);
      const { steps } = wasmHeapRun(c.order, c.start, c.op);
      expect(
        timedSteps(producer).length,
        `${c.name}: want one timestamped sequence per engine step (${steps.length}), got ${timedSteps(producer).length}`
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

const SEVEN_OPERATIONS_TIMEOUT_MS = 30_000;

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
          settle();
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
    },
    SEVEN_OPERATIONS_TIMEOUT_MS
  );
});
