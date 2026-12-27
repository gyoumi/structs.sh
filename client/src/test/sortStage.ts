import { type CanvasTarget, withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import type VisualiserController from '@/visualiser-src/controller/VisualiserController';
import type { SortingOperation } from '@/visualiser-src/sorting-visualiser/c/sortingProgram';
import GraphicalSortList from '@/visualiser-src/sorting-visualiser/data-structure/GraphicalSorts';
import HandWrittenSortList from './handWrittenSorts/HandWrittenSortList';
import {
  drawingDifferences,
  freshStages,
  pausedController,
  SECOND_STAGE,
  type Seen,
  settleLoad,
  STAGE,
} from './stages';

// The sorting page on two jsdom stages: today's page, which runs sorting.c, on
// STAGE, and the hand-written page it replaced on SECOND_STAGE. Everything
// visible in what they draw, and where they differ at any time of a sort.
// Needs stubSvgLayout() from ./svgLayout.

export type PageSort = 'bubble' | 'insertion' | 'selection' | 'merge' | 'quick';

export const PAGE_SORTS: { sort: PageSort; fn: SortingOperation }[] = [
  { sort: 'bubble', fn: 'bubble_sort' },
  { sort: 'insertion', fn: 'insertionSort' },
  { sort: 'selection', fn: 'selection_sort' },
  { sort: 'merge', fn: 'run_merge_sort' },
  { sort: 'quick', fn: 'run_quicksort' },
];

/** A sort on `target` (STAGE unless given), its timeline paused at the start. */
export const startSort = (
  list: GraphicalSortList,
  sort: PageSort,
  target: CanvasTarget = STAGE
): { producer: AnimationProducer; controller: VisualiserController } => {
  const producer = withCanvasTarget(target, () => list[sort]());
  return { producer, controller: pausedController(producer) };
};

/** A list on `target`, loaded with `data` as the page loads it, at rest. */
export const loadedList = <T extends GraphicalSortList>(
  List: new () => T,
  data: number[],
  target: CanvasTarget = STAGE
): T => {
  const list = withCanvasTarget(target, () => {
    const made = new List();
    made.load([...data]);
    return made;
  });
  settleLoad(target);
  return list;
};

/** A sort of `data` by today's page on its own stage, paused at the start. */
export const sortOnPage = (sort: PageSort, data: number[]) => {
  freshStages();
  const list = loadedList(GraphicalSortList, data);
  return { list, ...startSort(list, sort) };
};

const round = (value: number) => Math.round(value * 1000) / 1000;
const num = (el: Element, name: string) => round(Number(el.getAttribute(name) ?? NaN));
const paint = (el: Element, name: string) => (el.getAttribute(name) ?? 'none').toLowerCase();
const isA = (el: Element | undefined, tag: string) => el?.tagName.toLowerCase() === tag;

/** Every bar, seen or not, with its number, and every pointer that can be seen, in drawing order. */
export const sortDrawingOf = (target: CanvasTarget): Seen[] => {
  const shapes = [...document.querySelector(target.canvas)!.children];
  let bars = 0;
  let pointers = 0;
  return shapes.flatMap((el, index): Seen[] => {
    const next = shapes[index + 1];
    if (isA(el, 'rect') && isA(next, 'text')) {
      bars += 1;
      return [
        {
          name: `bar ${bars} (${next.textContent})`,
          look: {
            x: num(el, 'x'),
            y: num(el, 'y'),
            width: num(el, 'width'),
            height: num(el, 'height'),
            fill: paint(el, 'fill'),
            stroke: paint(el, 'stroke'),
            opacity: num(el, 'opacity'),
            'number x': num(next, 'x'),
            'number y': num(next, 'y'),
            'number fill': paint(next, 'fill'),
            'number opacity': num(next, 'opacity'),
          },
        },
      ];
    }
    if (isA(el, 'text') && isA(shapes[index - 1], 'rect')) return [];
    if (isA(el, 'polygon')) {
      // Quick sort draws i, then j. An earlier run's two stay in the svg, hidden.
      const name = pointers % 2 === 0 ? 'pointer i' : 'pointer j';
      pointers += 1;
      if (num(el, 'opacity') === 0) return [];
      const points = (el.getAttribute('points') ?? '').split(/[\s,]+/).map(Number);
      return [
        {
          name,
          look: {
            points: points.map(round).join(' '),
            fill: paint(el, 'fill'),
            opacity: num(el, 'opacity'),
          },
        },
      ];
    }
    return [{ name: `stray ${el.tagName} ${index}`, look: { opacity: num(el, 'opacity') } }];
  });
};

/** When each of a producer's steps plays, as VisualiserController lays them out: 25 ms apart. */
type Stretch = { start: number; end: number };
const stretchesOf = (producer: AnimationProducer): Stretch[] => {
  let now = 0;
  return producer.allRunners.map(({ runners }) => {
    const start = now + 25;
    now = start + Math.max(...runners.map((runner) => runner.duration()));
    return { start, end: now };
  });
};

/** Besides the stops: `every` step at nine times, or `one` time in each step, a different one from step to step. */
export type Closeness = 'every' | 'one';
const WITHIN = [0.01, 0.1, 0.35, 0.5, 0.75, 0.95];

/** The times inside each step to look at, besides the stops. */
const timesWithin = (stretches: Stretch[], closeness: Closeness): number[] =>
  stretches.flatMap(({ start, end }, index) => {
    // A step that takes no time (1 ms) is only looked at from outside. Halfway
    // through that millisecond, a colour the hand-written page set twice is a unit off.
    if (end - start <= 1) return [start - 12, end];
    const at = (part: number) => start + part * (end - start);
    if (closeness === 'one') return [at(WITHIN[index % WITHIN.length])];
    // Between two steps, then while colours that change at once, in 1 ms, do.
    return [start - 12, start + 0.5, ...WITHIN.map(at), end];
  });

export type SortPair = { today: GraphicalSortList; hand: HandWrittenSortList };

/** Both pages on fresh stages, loaded with `data`. */
export const loadedPair = (data: number[], Today = GraphicalSortList): SortPair => {
  freshStages();
  return {
    today: loadedList(Today, data, STAGE),
    hand: loadedList(HandWrittenSortList, data, SECOND_STAGE),
  };
};

const readouts = (controller: VisualiserController, time: number) =>
  JSON.stringify({
    line: controller.currentLine,
    counter: controller.counterAt(time),
    counters: controller.countersAt(time),
    trace: controller.traceAt(time),
  });

const readoutDifferences = (want: string, got: string) =>
  want === got ? [] : [`line, counts and trace: expected ${want}, actual ${got}`];

/** The first stop at another time, and the durations when they differ. */
const timelineDifferences = (want: VisualiserController, got: VisualiserController): string[] => {
  const [stops, actual] = [want.stepTimes, got.stepTimes];
  const first = [...stops, 0].findIndex((time, index) => time !== (actual[index] ?? 0));
  const at = (times: number[]) => (times[first] === undefined ? 'no stop' : `${times[first]} ms`);
  return [
    ...(first === -1
      ? []
      : [
          `stop ${first + 1} of ${stops.length}: expected at ${at(stops)}, actual ${at(actual)}, both after ${stops[first - 1] ?? 0} ms`,
        ]),
    ...(want.duration === got.duration
      ? []
      : [`duration: expected ${want.duration} ms, actual ${got.duration} ms`]),
  ];
};

/** How many differences are worth reading. */
const SHOWN = 4;

/** What differs at rest: the values, in order, and the drawing. */
const differencesAtRest = ({ today, hand }: SortPair, when: string): string[] => [
  ...(`${hand.data}` === `${today.data}`
    ? []
    : [`${when}: data expected [${hand.data}], actual [${today.data}]`]),
  ...drawingDifferences(sortDrawingOf(SECOND_STAGE), sortDrawingOf(STAGE))
    .slice(0, SHOWN)
    .map((difference) => `${when}: ${difference}`),
];

export type Visits = {
  closeness?: Closeness;
  /** Goes back through every time it looked at, too. */
  backwards?: boolean;
  /** Goes straight to these parts of the timeline, from 0 to 1, in this order, instead. */
  jumps?: number[];
};

const visitedTimes = (
  hand: VisualiserController,
  producer: AnimationProducer,
  { closeness = 'every', backwards = false, jumps }: Visits
): number[] => {
  if (jumps) return jumps.map((part) => Math.round(part * hand.duration));
  const forwards = [...hand.stepTimes, ...timesWithin(stretchesOf(producer), closeness)].sort(
    (a, b) => a - b
  );
  return backwards ? [...forwards, ...[...forwards].reverse(), 0] : forwards;
};

/**
 * Runs `sort` on both pages and compares them: the duration, the times stepping
 * stops at, and at each time visited, the drawing, the line, the counts and the
 * trace. Then plays both to the end and compares them at rest. Gives the first
 * differences, today's page against the hand-written one, or none.
 */
export const sortDifferences = (pair: SortPair, sort: PageSort, visits: Visits = {}): string[] => {
  const what = `${sort} on [${pair.hand.data}]`;
  const today = startSort(pair.today, sort, STAGE);
  const hand = startSort(pair.hand, sort, SECOND_STAGE);
  const lasts = timelineDifferences(hand.controller, today.controller);
  if (lasts.length > 0) return lasts.map((difference) => `${what}: ${difference}`);
  const laidOut = stretchesOf(hand.producer).at(-1)?.end ?? 0;
  if (laidOut !== hand.controller.duration) {
    return [`${what}: the test put the steps' end at ${laidOut}, not ${hand.controller.duration}`];
  }

  let found: string[] = [];
  let previous = 0;
  visitedTimes(hand.controller, hand.producer, visits).some((time) => {
    [today, hand].forEach(({ controller }) => controller.seekTime(time));
    const from = time < previous ? `, coming back from ${previous}` : '';
    previous = time;
    found = [
      ...readoutDifferences(readouts(hand.controller, time), readouts(today.controller, time)),
      ...drawingDifferences(sortDrawingOf(SECOND_STAGE), sortDrawingOf(STAGE)),
    ]
      .slice(0, SHOWN)
      .map(
        (difference) =>
          `${what} at ${time} of ${hand.controller.duration} ms${from} (line ${hand.controller.currentLine}): ${difference}`
      );
    return found.length > 0;
  });
  if (found.length > 0) return found;

  [today, hand].forEach(({ controller }) => controller.finish());
  // A motion that was left off the timeline would play by itself.
  [STAGE, SECOND_STAGE].forEach(settleLoad);
  return differencesAtRest(pair, `after ${what}`);
};

/** What a person does on the page: a sort, one left part of the way through, or adding or removing values. */
export type PageAction = PageSort | { leave: PageSort } | { add: number[] } | { remove: number[] };

const doOnBoth = ({ today, hand }: SortPair, act: (list: GraphicalSortList) => unknown) => {
  withCanvasTarget(STAGE, () => act(today));
  withCanvasTarget(SECOND_STAGE, () => act(hand));
  [STAGE, SECOND_STAGE].forEach(settleLoad);
};

/** Leaves a sort part of the way through on both pages, as pressing Run again does, and compares them. */
const differencesOnLeaving = (pair: SortPair, sort: PageSort): string[] => {
  const runs = [startSort(pair.today, sort, STAGE), startSort(pair.hand, sort, SECOND_STAGE)];
  runs.forEach(({ controller }) => {
    controller.seekTime(controller.duration * 0.4);
    controller.finish();
  });
  [STAGE, SECOND_STAGE].forEach(settleLoad);
  return differencesAtRest(pair, `after leaving ${sort} on [${pair.hand.data}]`);
};

/** Does the same things on both pages in turn, comparing each sort, and the pages after every action. */
export const sessionDifferences = (
  pair: SortPair,
  actions: PageAction[],
  visits: Visits = {}
): string[] => {
  let found: string[] = [];
  actions.some((action, index) => {
    if (typeof action === 'string') {
      found = sortDifferences(pair, action, visits);
    } else if ('leave' in action) {
      found = differencesOnLeaving(pair, action.leave);
    } else {
      doOnBoth(pair, (list) =>
        'add' in action ? list.append([...action.add]) : list.delete([...action.remove])
      );
      found = differencesAtRest(pair, `after ${JSON.stringify(action)}`);
    }
    found = found.map((difference) => `action ${index + 1}: ${difference}`);
    return found.length > 0;
  });
  return found;
};
