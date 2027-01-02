// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { canvasTheme, setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import {
  describeListOp,
  LIST_RECORDINGS,
  listSessionWith,
} from '@/Services/compiler/__tests__/listStepsTestKit';
import {
  drawingDifferences,
  freshStages,
  pausedController,
  SECOND_STAGE,
  STAGE,
} from '@/test/stages';
import {
  compiledProducer,
  compiledSteps,
  listDrawingOf,
  loadedList,
  playOn,
} from '@/test/listStage';
import { stubSvgLayout } from '@/test/svgLayout';
import linkedList from '../c/linked_list.c?session';

// LinkedListStepAnimationProducer (step 5c, "Playing the steps" in
// docs/structs-compiler.md), and checks that listDrawingOf, which the list's
// tests read a drawing with, sees what it should. Needs the instrumenter built first:
// `pnpm run instrumenter`.

stubSvgLayout({ groups: true });
beforeEach(() => setCanvasTheme(canvasThemes.light));
afterEach(() => setCanvasTheme());

describe('the tests’ reading of a list', () => {
  it('names everything a loaded list shows, and nothing hidden', () => {
    freshStages();
    loadedList(SECOND_STAGE, [10, 20]);
    expect(
      listDrawingOf(SECOND_STAGE).map(({ name }) => name),
      'GraphicalLinkedList loaded with [10, 20], at rest: what listDrawingOf sees'
    ).toEqual([
      'the word head',
      'head arrow',
      'head arrowhead',
      "node 10's arrow",
      "node 10's arrowhead",
      "node 10's circle",
      "node 10's label",
      "node 20's circle",
      "node 20's label",
    ]);
  });

  const canvas = (target: typeof SECOND_STAGE) => document.querySelector(target.canvas)!;
  const nodeParts = (n: number) => {
    const shapes = [...canvas(STAGE).children].filter((el) => el.tagName === 'circle');
    const circle = shapes[n];
    return { circle, arrow: circle.previousElementSibling!, label: circle.nextElementSibling! };
  };
  const marker = (path: Element) =>
    document.getElementById(/#([^")]+)/.exec(path.getAttribute('marker-end')!)![1])!;
  const headArrow = () => canvas(STAGE).querySelector('path')!;

  it.each([
    {
      what: "a circle's colour",
      change: () => nodeParts(0).circle.setAttribute('stroke', canvasTheme.danger),
    },
    { what: "a circle's place", change: () => nodeParts(1).circle.setAttribute('cx', '999') },
    {
      what: "a label's colour",
      change: () => nodeParts(1).label.setAttribute('fill', canvasTheme.danger),
    },
    { what: "a label's place", change: () => nodeParts(0).label.setAttribute('y', '1') },
    {
      what: "an arrow's path",
      change: () => nodeParts(0).arrow.setAttribute('d', 'M 0 0 Q 1 1 2 2'),
    },
    { what: "an arrow's opacity", change: () => nodeParts(0).arrow.setAttribute('opacity', '0.5') },
    {
      what: "an arrowhead's colour",
      change: () => marker(nodeParts(0).arrow).setAttribute('fill', canvasTheme.danger),
    },
    { what: 'a hidden arrow shown', change: () => nodeParts(1).arrow.setAttribute('opacity', '1') },
    {
      what: 'a node hidden',
      change: () => Object.values(nodeParts(1)).forEach((el) => el.setAttribute('opacity', '0')),
    },
    {
      what: "the head arrow's path",
      change: () => headArrow().setAttribute('d', 'M 0 0 Q 1 1 2 2'),
    },
    { what: 'the head arrow hidden', change: () => headArrow().setAttribute('opacity', '0') },
    {
      what: 'the word head moved',
      change: () => canvas(STAGE).querySelector('text')!.setAttribute('x', '0'),
    },
    {
      what: 'curr shown',
      change: () => canvas(STAGE).querySelector('#current')!.setAttribute('opacity', '1'),
    },
    {
      what: 'prev in another place',
      change: () => {
        [SECOND_STAGE, STAGE].forEach((t) =>
          canvas(t).querySelector('#prev')!.setAttribute('opacity', '1')
        );
        canvas(STAGE)
          .querySelector('#prev path')!
          .setAttribute('d', 'M118 27L125 1L132 27L125 23L118 27Z');
      },
    },
    {
      what: 'something else drawn',
      change: () =>
        canvas(STAGE).insertAdjacentHTML(
          'beforeend',
          '<rect x="1" y="1" width="9" height="9"></rect>'
        ),
    },
  ])('sees $what', ({ what, change }) => {
    freshStages();
    loadedList(SECOND_STAGE, [10, 20]);
    loadedList(STAGE, [10, 20]);
    expect(
      drawingDifferences(listDrawingOf(SECOND_STAGE), listDrawingOf(STAGE)),
      '[10, 20] loaded alike on both stages: differences before any change'
    ).toEqual([]);
    change();
    expect(
      drawingDifferences(listDrawingOf(SECOND_STAGE), listDrawingOf(STAGE)).length,
      `[10, 20] loaded alike, then ${what} on one of them: differences drawingDifferences reports`
    ).toBeGreaterThan(0);
  });
});

const EXISTING_DURATIONS = [1, 400];

describe('LinkedListStepAnimationProducer uses only existing motions', () => {
  it('every runner lasts 1 or 400 ms, in all 27 recordings', async () => {
    const sessions = await Promise.all(
      LIST_RECORDINGS.map(({ name, case: c }) => listSessionWith(name, linkedList, c.data))
    );
    const odd = LIST_RECORDINGS.flatMap(({ name, case: c }, i) => {
      freshStages();
      const list = loadedList(STAGE, c.data);
      const { steps, code } = compiledSteps(sessions[i], c.operation);
      const producer = compiledProducer(list, code);
      playOn(producer, steps);
      return producer.allRunners.flatMap((info, phase) =>
        info.runners
          .map((runner) => runner.duration())
          .filter((ms) => !EXISTING_DURATIONS.includes(ms))
          .map(
            (ms) =>
              `${name}, ${describeListOp(c.operation)}, phase ${phase + 1} (line ${info.line}): a ${ms} ms runner`
          )
      );
    });
    expect(
      odd,
      "the list's motions last 1 ms (highlightCode, putting a pointer or arrow in place before it shows) or 400 ms (svg.js's default, everything else). Runners of other lengths"
    ).toEqual([]);
  });
});

describe('play([]) adds nothing and leaves the list', () => {
  it.each([
    { name: 'an empty list', data: [] },
    { name: 'a loaded list', data: [10, 20, 30] },
  ])('on a new producer, for $name', ({ data }) => {
    freshStages();
    const list = loadedList(STAGE, data);
    const { head, length } = list;
    const before = listDrawingOf(STAGE);
    const producer = compiledProducer(list, 'void nothing(void) {\n}');
    playOn(producer, []);
    expect(producer.allRunners.length, `new producer on [${data}], play([]): phases added`).toBe(0);
    expect(producer.currentSequence.length, `play([]) on [${data}]: runners left unfinished`).toBe(
      0
    );
    expect(
      { sameHead: list.head === head, length: list.length },
      `play([]) on [${data}]: list.head the same node as before, and list.length`
    ).toEqual({ sameHead: true, length });
    expect(
      drawingDifferences(before, listDrawingOf(STAGE)),
      `play([]) on [${data}]: the drawing before (expected) against after (actual)`
    ).toEqual([]);
  });

  it('after a real operation, on the same producer', async () => {
    const data = [10, 20, 30];
    freshStages();
    const list = loadedList(STAGE, data);
    const session = await listSessionWith('play([]) after append(40)', linkedList, data);
    const { steps, code } = compiledSteps(session, { command: 'append', args: [40] });
    const producer = compiledProducer(list, code);
    playOn(producer, steps);
    const phases = producer.allRunners.length;
    const { head, length } = list;
    playOn(producer, []);
    expect(
      producer.allRunners.length,
      `append(40) on [${data}] gave ${phases} phases; then play([]): phases`
    ).toBe(phases);
    expect(
      {
        sameHead: list.head === head,
        length: list.length,
        stops: pausedController(producer).stepTimes.length,
      },
      `append(40) on [${data}], then play([]): list.head the same node, list.length, and "Next step" stops (one per step)`
    ).toEqual({ sameHead: true, length, stops: steps.length });
  });
});
