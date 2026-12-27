// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { formatArray } from '@/test/sortingParity';
import { loadedList, type PageSort, sortDrawingOf, startSort } from '@/test/sortStage';
import { freshStages, SECOND_STAGE, settleLoad, STAGE, unlikeNew } from '@/test/stages';
import { stubSvgLayout } from '@/test/svgLayout';

// Several things in turn on one sorting page: sorts run again, left part of the
// way through, and values added and removed between them. After each, the page
// should look like a new page on the same values, and each sort should play as
// it does there. A new page's sorts are checked in
// ../animation-producer/SortsStepAnimationProducer.test.ts.

stubSvgLayout();
beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  freshStages();
});
afterEach(() => setCanvasTheme());

type Action = PageSort | { leave: PageSort } | { add: number[] } | { remove: number[] };

const SORTS: PageSort[] = ['bubble', 'insertion', 'selection', 'merge', 'quick'];
const inOrder = (values: number[]) => [...values].sort((a, b) => a - b);

/** The values after `action` on `values`. */
const valuesAfter = (values: number[], action: Action): number[] => {
  if (typeof action === 'string' || 'leave' in action) return inOrder(values);
  if ('add' in action) return [...values, ...action.add];
  return values.filter((value) => !action.remove.includes(value));
};

/** A new page on `values`, on the second stage, which it empties first. */
const newPage = (values: number[]) => {
  document.querySelector(SECOND_STAGE.canvas)!.replaceChildren();
  return loadedList(values, SECOND_STAGE);
};

/** What STAGE shows and a new page on `values` doesn't, or the other way round. */
const unlikeNewPage = (values: number[]): string[] => {
  newPage(values);
  return unlikeNew(sortDrawingOf(SECOND_STAGE), sortDrawingOf(STAGE));
};

type List = ReturnType<typeof loadedList>;

/** Runs `sort` here and on a new page on the same values, and compares them at every stop and just before it. */
const playedUnlikeNew = (list: List, sort: PageSort): string[] => {
  const fresh = startSort(newPage(list.data), sort, SECOND_STAGE).controller;
  const here = startSort(list, sort).controller;
  if (`${fresh.stepTimes}` !== `${here.stepTimes}`) {
    return [`stops at ${here.stepTimes}, and on a new page at ${fresh.stepTimes}`];
  }
  const problems = fresh.stepTimes
    .flatMap((stop) => [stop - 100, stop])
    .flatMap((time) => {
      [fresh, here].forEach((controller) => controller.seekTime(time));
      return unlikeNew(sortDrawingOf(SECOND_STAGE), sortDrawingOf(STAGE)).map(
        (problem) => `at ${time} of ${fresh.duration} ms, line ${fresh.currentLine}: ${problem}`
      );
    });
  here.finish();
  return problems;
};

const act = (list: List, action: Action): string[] => {
  if (typeof action === 'string') return playedUnlikeNew(list, action);
  if ('leave' in action) {
    // As pressing Run again does: the sort jumps to its end.
    const { controller } = startSort(list, action.leave);
    controller.seekTime(controller.duration * 0.4);
    controller.finish();
    return [];
  }
  withCanvasTarget(STAGE, () =>
    'add' in action ? list.append([...action.add]) : list.delete([...action.remove])
  );
  return [];
};

const checkSession = (data: number[], actions: Action[]) => {
  const list = loadedList(data);
  let values = data;
  actions.forEach((action, index) => {
    const what = `${JSON.stringify(actions)} from ${formatArray(data)}, action ${index + 1} (${JSON.stringify(action)} on ${formatArray(values)})`;
    const played = act(list, action);
    expect(played.slice(0, 4), `${what}: played differently from a new page`).toEqual([]);
    // A motion left off the timeline would play by itself.
    settleLoad(STAGE);
    values = valuesAfter(values, action);
    expect(list.data, `${what}: the page's values`).toEqual(values);
    expect(
      unlikeNewPage(values).slice(0, 4),
      `${what}: what the page shows afterwards, against a new page on ${formatArray(values)}`
    ).toEqual([]);
  });
};

describe('several things in turn on one page', () => {
  it.each<{ name: string; data: number[]; actions: Action[] }>([
    {
      name: 'every sort, each on what the last one sorted',
      data: [30, 10, 30, 20, 10],
      actions: ['quick', 'merge', 'bubble', 'selection', 'insertion', 'quick'],
    },
    {
      name: 'every sort, with new values added before each',
      data: [20, 10],
      actions: [
        'merge',
        { add: [5] },
        'quick',
        { add: [15, 5] },
        'bubble',
        { add: [0] },
        'insertion',
        { add: [12] },
        'selection',
        { add: [99, 1] },
        'merge',
      ],
    },
    {
      name: 'every sort, with values removed before each, down to none',
      data: [70, 30, 50, 10, 60, 20, 40, 30],
      actions: [
        'quick',
        { remove: [30] },
        'merge',
        { remove: [70, 999] },
        'insertion',
        { add: [35, 5] },
        { remove: [10] },
        'selection',
        { remove: [5] },
        'bubble',
        { remove: [20, 35, 40, 50, 60] },
        'quick',
        { add: [2, 1] },
        'merge',
      ],
    },
    ...SORTS.map((sort) => ({
      name: `${sort} sort twice, then again with a value to place`,
      data: [30, 10, 20, 10],
      actions: [sort, sort, { add: [15] }, sort],
    })),
    ...SORTS.map((sort, index) => ({
      name: `${sort} sort left part of the way through for another`,
      data: [40, 10, 60, 30, 50, 20],
      actions: [{ leave: sort }, { add: [35, 5] }, { leave: sort }, SORTS[(index + 1) % 5]],
    })),
  ])('$name', ({ data, actions }) => {
    checkSession(data, actions);
    expect(actions.length, 'things done').toBeGreaterThan(3);
  });

  it('in the dark theme', () => {
    setCanvasTheme(canvasThemes.dark);
    checkSession([30, 10, 40, 20], [...SORTS, { add: [15] }, ...SORTS]);
    const { ink } = canvasThemes.dark;
    expect(
      sortDrawingOf(STAGE).map(({ look }) => look.fill),
      'every bar at the end, in the dark theme’s ink'
    ).toEqual(Array(5).fill(ink.toLowerCase()));
  });
});
