// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import {
  describeListOp,
  type ListOp,
  listSessionWith,
} from '@/Services/compiler/__tests__/listStepsTestKit';
import {
  COMPARISON_TIMEOUT,
  COMPILED,
  drawingDifferences,
  freshStages,
  PAGE,
  pausedController,
} from '@/test/bstStepParity';
import {
  compareLists,
  compiledProducer,
  compiledSteps,
  describeInput,
  listDrawingOf,
  loadedList,
  loadedPage,
  onPage,
  playOn,
} from '@/test/listStepParity';
import { compareListOperations, randomListSequences } from '@/test/listStepRuns';
import { stubSvgLayout } from '@/test/svgLayout';
import linkedList from '../c/linked_list.c?session';

// The compiled linked list page against today's over several operations on
// one list, each with a new producer as the page makes one, and one producer
// whose play() is called once per operation. Needs the instrumenter built
// first: `pnpm run instrumenter`.

stubSvgLayout({ groups: true });
vi.setConfig({ testTimeout: COMPARISON_TIMEOUT });
beforeEach(() => setCanvasTheme(canvasThemes.light));
afterEach(() => setCanvasTheme());

const op = (command: string, ...args: number[]): ListOp => ({ command, args });

const SEQUENCES: { name: string; data: number[]; ops: ListOp[] }[] = [
  {
    name: 'emptied, then built again from empty',
    data: [10, 20],
    ops: [
      op('delete', 1),
      op('delete', 0),
      op('search', 10),
      op('append', 7),
      op('prepend', 7),
      op('insert', 7, 1),
    ],
  },
  {
    name: 'a node deleted from the middle, then one inserted where it was, then searched for',
    data: [10, 20, 30, 40],
    ops: [op('delete', 2), op('insert', 30, 2), op('search', 30), op('delete', 3)],
  },
  {
    name: 'repeated and negative values, at both ends',
    data: [-5, 7, -5],
    ops: [
      op('prepend', 7),
      op('append', -5),
      op('search', -5),
      op('delete', 0),
      op('insert', 7, 4),
    ],
  },
];

describe('LinkedListStepAnimationProducer plays several operations on one list like the page', () => {
  it.each(SEQUENCES)('$name', async ({ name, data, ops }) => {
    const { visibleAtRest, expectedAtRest } = await compareListOperations(name, data, ops);
    expect(
      visibleAtRest,
      `${name}: ${ops.map(describeListOp).join(', ')} on [${data}]: things the page shows at rest before and after each operation, or the comparison saw nothing`
    ).toEqual(expectedAtRest);
  });

  it.each(SEQUENCES)('$name, in the dark theme', async ({ name, data, ops }) => {
    setCanvasTheme(canvasThemes.dark);
    const { visibleAtRest, expectedAtRest } = await compareListOperations(
      `${name}, dark theme`,
      data,
      ops
    );
    expect(
      visibleAtRest,
      `${name}, dark theme: things the page shows at rest before and after each operation, or the comparison saw nothing`
    ).toEqual(expectedAtRest);
  });

  it.each(randomListSequences(20261226, 6, 5))(
    'seed $seed: 5 random operations',
    async ({ seed, data, ops }) => {
      const { visibleAtRest, expectedAtRest } = await compareListOperations(
        `seed ${seed}`,
        data,
        ops
      );
      expect(
        visibleAtRest,
        `seed ${seed}: ${ops.map(describeListOp).join(', ')} on [${data}]: things the page shows at rest before and after each operation, or the comparison saw nothing`
      ).toEqual(expectedAtRest);
    }
  );
});

// One operation's code is shown, so each case plays the same operation again,
// as BST's insertAll does.
describe('play() called again on the same producer', () => {
  it.each([
    { data: [10, 20, 30], ops: [op('append', 40), op('append', 50)] },
    { data: [10, 20, 30], ops: [op('insert', 15, 1), op('insert', 25, 3), op('insert', 35, 5)] },
    { data: [3, 3, 4], ops: [op('delete', 1), op('delete', 0)] },
  ])(
    '$ops.0.command $ops.length times: one operation after another, as the page plays them one by one',
    async ({ data, ops }) => {
      freshStages();
      const page = loadedPage(data);
      const list = loadedList(COMPILED, data);
      const session = await listSessionWith('play twice', linkedList, data);
      const played = ops.map((o) => ({ op: o, ...compiledSteps(session, o) }));
      const producer = compiledProducer(list, played[0].code);
      played.forEach(({ steps }) => playOn(producer, steps));
      const compiled = pausedController(producer);
      const context = `${ops.map(describeListOp).join(', ')} on [${data}], one LinkedListStepAnimationProducer with play() once per operation, against the page's operations one after another\nInput to the producer:\n${describeInput(played)}`;

      const failures: string[] = [];
      const expectedStops: number[] = [];
      let offset = 0;
      ops.forEach((o, i) => {
        const onPageNow = pausedController(onPage(page, o));
        // The controller stops 1 ms after a step's end, but the timeline's last
        // stop is its end: in one timeline, an operation's last step that isn't
        // the timeline's stops 1 ms after it.
        const last = i === ops.length - 1;
        expectedStops.push(
          ...onPageNow.stepTimes.map((t, k, all) =>
            !last && k === all.length - 1 ? onPageNow.duration + 1 + offset : t + offset
          )
        );
        // Where one operation meets the next, the shared timeline differs from
        // two separate ones whatever plays: the track gives the next step's
        // focus from 1 ms before it starts, and the page's next operation has
        // no line marked until its first phase, where one producer keeps the
        // last line. So the samples stop 2 ms before an operation's end, and
        // after the first, start as its first phase does, 25 ms in.
        const [from, to] = [i === 0 ? 0 : 25, last ? onPageNow.duration : onPageNow.duration - 2];
        const samples = [
          ...new Set([
            from,
            to,
            ...onPageNow.stepTimes.flatMap((t) => [t - 200, t - 1, t]),
            ...Array.from({ length: Math.floor(onPageNow.duration / 50) }, (_, k) => k * 50),
          ]),
        ]
          .filter((t) => t >= from && t <= to)
          .sort((a, b) => a - b);
        samples.forEach((t) => {
          if (failures.length >= 3) return;
          onPageNow.seekTime(t);
          compiled.seekTime(t + offset);
          const problems = drawingDifferences(listDrawingOf(PAGE), listDrawingOf(COMPILED));
          if (onPageNow.currentLine !== compiled.currentLine)
            problems.unshift(
              `highlighted line: expected ${onPageNow.currentLine}, actual ${compiled.currentLine}`
            );
          const [want, got] = [
            JSON.stringify(onPageNow.track.focusAt(t)),
            JSON.stringify(compiled.track.focusAt(t + offset)),
          ];
          if (want !== got) problems.unshift(`focusAt: expected ${want}, actual ${got}`);
          if (problems.length)
            failures.push(
              `At ${t + offset} ms, ${t} ms into operation ${i + 1}, ${describeListOp(o)}:\n  ${problems.join('\n  ')}`
            );
        });
        onPageNow.finish();
        offset += onPageNow.duration;
      });
      expect(
        { stepTimes: compiled.stepTimes, duration: compiled.duration },
        `${context}\nstepTimes ("Next step" stops) and duration: the page's for each operation, one after another`
      ).toEqual({ stepTimes: expectedStops, duration: offset });
      expect(
        compiled.stepTimes.length,
        `${context}\n"Next step" stops: one per step given to play()`
      ).toBe(played.reduce((n, { steps }) => n + steps.length, 0));
      expect(failures, `${context}\nThe drawings differ:\n${failures.join('\n')}`).toEqual([]);
      compiled.finish();
      compareLists(context.split('\n')[0], page, list);
    }
  );
});
