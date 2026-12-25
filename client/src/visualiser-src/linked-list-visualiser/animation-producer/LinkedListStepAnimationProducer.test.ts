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
  COMPILED,
  drawingDifferences,
  freshStages,
  PAGE,
  pausedController,
} from '@/test/bstStepParity';
import {
  compiledProducer,
  compiledSteps,
  listDrawingOf,
  loadedList,
  loadedPage,
  onPage,
  playOn,
} from '@/test/listStepParity';
import { stubSvgLayout } from '@/test/svgLayout';
import linkedList from '../c/linked_list.c?session';

// What the side-by-side parity tests can't show about
// LinkedListStepAnimationProducer (step 5c, "Playing the steps" in
// docs/structs-compiler.md), and checks that those tests' reading of the
// drawing sees what it should. Needs the instrumenter built first:
// `pnpm run instrumenter`.

stubSvgLayout({ groups: true });
beforeEach(() => setCanvasTheme(canvasThemes.light));
afterEach(() => setCanvasTheme());

describe('the parity tests’ reading of a list', () => {
  it('names everything a loaded list shows, and nothing hidden', () => {
    freshStages();
    loadedList(PAGE, [10, 20]);
    expect(
      listDrawingOf(PAGE).map(({ name }) => name),
      'GraphicalLinkedList loaded with [10, 20], at rest: what the parity tests see'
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

  const canvas = (target: typeof PAGE) => document.querySelector(target.canvas)!;
  const nodeParts = (n: number) => {
    const shapes = [...canvas(COMPILED).children].filter((el) => el.tagName === 'circle');
    const circle = shapes[n];
    return { circle, arrow: circle.previousElementSibling!, label: circle.nextElementSibling! };
  };
  const marker = (path: Element) =>
    document.getElementById(/#([^")]+)/.exec(path.getAttribute('marker-end')!)![1])!;
  const headArrow = () => canvas(COMPILED).querySelector('path')!;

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
      change: () => canvas(COMPILED).querySelector('text')!.setAttribute('x', '0'),
    },
    {
      what: 'curr shown',
      change: () => canvas(COMPILED).querySelector('#current')!.setAttribute('opacity', '1'),
    },
    {
      what: 'prev in another place',
      change: () => {
        [PAGE, COMPILED].forEach((t) =>
          canvas(t).querySelector('#prev')!.setAttribute('opacity', '1')
        );
        canvas(COMPILED)
          .querySelector('#prev path')!
          .setAttribute('d', 'M118 27L125 1L132 27L125 23L118 27Z');
      },
    },
    {
      what: 'something else drawn',
      change: () =>
        canvas(COMPILED).insertAdjacentHTML(
          'beforeend',
          '<rect x="1" y="1" width="9" height="9"></rect>'
        ),
    },
  ])('sees $what', ({ what, change }) => {
    freshStages();
    loadedList(PAGE, [10, 20]);
    loadedList(COMPILED, [10, 20]);
    expect(
      drawingDifferences(listDrawingOf(PAGE), listDrawingOf(COMPILED)),
      '[10, 20] loaded alike on both stages: differences before any change'
    ).toEqual([]);
    change();
    expect(
      drawingDifferences(listDrawingOf(PAGE), listDrawingOf(COMPILED)).length,
      `[10, 20] loaded alike, then ${what} on the compiled stage only: differences the parity tests report`
    ).toBeGreaterThan(0);
  });
});

describe('LinkedListStepAnimationProducer uses only existing motions', () => {
  it('every runner lasts as long as one of the page’s own runners does, in all 27 recordings', async () => {
    const pageDurations = new Set<number>();
    const odd: string[] = [];
    const sessions = await Promise.all(
      LIST_RECORDINGS.map(({ name, case: c }) => listSessionWith(name, linkedList, c.data))
    );
    LIST_RECORDINGS.forEach(({ name, case: c }, i) => {
      freshStages();
      const page = loadedPage(c.data);
      const list = loadedList(COMPILED, c.data);
      onPage(page, c.operation).allRunners.forEach((info) =>
        info.runners.forEach((r) => pageDurations.add(r.duration()))
      );
      const { steps, code } = compiledSteps(sessions[i], c.operation);
      const producer = compiledProducer(list, code);
      playOn(producer, steps);
      producer.allRunners.forEach((info, phase) =>
        info.runners.forEach((r) =>
          odd.push(
            `${name}, ${describeListOp(c.operation)}, phase ${phase + 1} (line ${info.line}): ${r.duration()} ms`
          )
        )
      );
    });
    expect(
      odd.filter((line) => !pageDurations.has(Number(/(\d+) ms$/.exec(line)![1]))),
      `runners of the compiled producer whose length no runner of today's page has (the page's: ${[...pageDurations].sort((a, b) => a - b).join(', ')} ms)`
    ).toEqual([]);
  });
});

describe('play([]) adds nothing and leaves the list', () => {
  it.each([
    { name: 'an empty list', data: [] },
    { name: 'a loaded list', data: [10, 20, 30] },
  ])('on a new producer, for $name', ({ data }) => {
    freshStages();
    const list = loadedList(COMPILED, data);
    const { head, length } = list;
    const before = listDrawingOf(COMPILED);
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
      drawingDifferences(before, listDrawingOf(COMPILED)),
      `play([]) on [${data}]: the drawing before (expected) against after (actual)`
    ).toEqual([]);
  });

  it('after a real operation, on the same producer', async () => {
    const data = [10, 20, 30];
    freshStages();
    const list = loadedList(COMPILED, data);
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
