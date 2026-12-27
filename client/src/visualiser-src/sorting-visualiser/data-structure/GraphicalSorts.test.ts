// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { DataStructure } from '@/visualiser-src/common/typedefs';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { formatArray } from '@/test/sortingParity';
import { loadedList, PAGE_SORTS, sortDrawingOf } from '@/test/sortStage';
import { freshStages, settleLoad, STAGE } from '@/test/stages';
import { stubSvgLayout } from '@/test/svgLayout';
import { openSorting } from '../c/sortingProgram';
import GraphicalSortList from './GraphicalSorts';

// The sorting page on sorting.c (step 8c, section 24 of
// docs/structs-compiler.md), through VisualiserController as the page's Run
// drives it: the values and the code after a sort, and an array too long to
// record. A browser that can't open sorting.c is in
// GraphicalSorts.opening.test.ts. Needs `pnpm run instrumenter`.

const TOO_LONG = 'This array is too long to sort here. Try a shorter one.';
const noop = () => {};

stubSvgLayout();
beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  freshStages();
});
afterEach(() => setCanvasTheme());

/** The sorting page's controller with `data` loaded, as a link opens it. */
const openPage = (data: number[]) => {
  const controller = withCanvasTarget(STAGE, () => {
    const made = new VisualiserController(DataStructure.SORTING);
    made.loadData([...data]);
    return made;
  });
  settleLoad(STAGE);
  return controller;
};

const run = (controller: VisualiserController, command: string, ...args: string[]) =>
  withCanvasTarget(STAGE, () => controller.doOperation(command, noop, ...args));

const shown = (controller: VisualiserController) => ({
  drawing: sortDrawingOf(STAGE),
  data: controller.data,
  code: controller.code,
  duration: controller.duration,
  stepTimes: controller.stepTimes,
  time: controller.time,
  playback: controller.playback,
});

/** The code panel's lines, as drawn. */
const codeDrawn = () =>
  [...document.querySelectorAll(`${STAGE.code} > text`)].map((line) => line.textContent!.trim());

const DATA = [30, 10, 30, -20, 10];
const SORTED = [-20, 10, 10, 30, 30];

describe.each(PAGE_SORTS)('$sort sort', ({ sort, fn }) => {
  it('leaves the values in their new order, for sharing, a theme switch and the next sort', () => {
    const controller = openPage(DATA);
    expect(run(controller, sort), `Run ${sort} on ${formatArray(DATA)}: no message`).toBe('');
    controller.finish();
    expect(controller.data, `the page's data after ${sort} on ${formatArray(DATA)}`).toEqual(
      SORTED
    );
    expect(
      controller.snapshotState(),
      `what a theme switch draws again after ${sort} on ${formatArray(DATA)}`
    ).toEqual(SORTED);
  });

  it('shows the C it runs', () => {
    const controller = openPage(DATA);
    run(controller, sort);
    const code = openSorting().code(fn);
    expect(controller.code, `the code panel's text for ${sort}: sorting.c's ${fn}`).toBe(code);
    expect(
      codeDrawn(),
      `the lines drawn in the code canvas for ${sort}: sorting.c's ${fn}`
    ).toEqual(code.split('\n').map((line) => line.trim()));
  });

  it('is checked for length as the sort it is', () => {
    const list = loadedList(GraphicalSortList, DATA);
    const isTooLong = vi.spyOn(openSorting(), 'isTooLong');
    list.validateOperation(sort);
    const checked = [...isTooLong.mock.calls];
    isTooLong.mockRestore();
    expect(
      checked,
      `what validateOperation('${sort}') on ${formatArray(DATA)} asks sorting.c about`
    ).toEqual([[fn, DATA]]);
  });

  it('says nothing about an array it can sort', () => {
    expect(
      [DATA, [42], []].map((data) => loadedList(GraphicalSortList, data).validateOperation(sort)),
      `validateOperation('${sort}') on ${formatArray(DATA)}, [42] and []`
    ).toEqual(['', '', '']);
  });
});

it('refuses no sort on 30 values, the longest array the page is recorded with', () => {
  const data = Array.from({ length: 30 }, (_, i) => (i * 37) % 100);
  const messages = PAGE_SORTS.map(({ sort }) =>
    loadedList(GraphicalSortList, data).validateOperation(sort)
  );
  expect(messages, `validateOperation of every sort on ${formatArray(data)}`).toEqual(
    PAGE_SORTS.map(() => '')
  );
});

describe('an array too long to record', () => {
  /** 99, 99, 98, 98 and so on. Bubble and insertion sort reach the recorder's 100,000 steps on it; merge sort doesn't. */
  const LONG = Array.from({ length: 200 }, (_, i) => 99 - Math.floor(i / 2));

  it('is refused by the sorts that are too long, but not by merge sort, and can still be changed', () => {
    const list = loadedList(GraphicalSortList, LONG);
    expect(
      [
        list.validateOperation('bubble'),
        list.validateOperation('insertion'),
        list.validateOperation('merge'),
        list.validateOperation('append'),
        list.validateOperation('delete'),
      ],
      'validateOperation on 200 values, largest first: bubble, insertion and merge sort, adding 5 and removing 5'
    ).toEqual([TOO_LONG, TOO_LONG, '', '', '']);
  });

  it('is left as it was by Run, and sorts once enough values are removed', () => {
    const controller = openPage(LONG);
    const before = shown(controller);
    expect(run(controller, 'bubble'), 'Run bubble on 200 values: the message').toBe(TOO_LONG);
    expect(shown(controller), 'the page after the refusal, as before it').toEqual(before);
    const kept = [40, 40, 20, 20];
    const others = [...new Set(LONG)].filter((value) => !kept.includes(value));
    expect(run(controller, 'delete', others.join(' ')), 'Remove all but 40 and 20: message').toBe(
      ''
    );
    settleLoad(STAGE);
    expect(controller.data, 'the values left').toEqual(kept);
    expect(run(controller, 'bubble'), `Run bubble on ${formatArray(kept)}: no message`).toBe('');
    controller.finish();
    expect(controller.data, `the data after bubble on ${formatArray(kept)}`).toEqual([
      20, 20, 40, 40,
    ]);
  });

  it('refused in the middle of another sort, leaves that sort where it was', () => {
    const controller = openPage(DATA);
    run(controller, 'merge');
    controller.pause();
    controller.seekTime(Math.round(controller.duration / 2));
    const before = shown(controller);
    // An array long enough to be refused takes too long to play here.
    const isTooLong = vi.spyOn(openSorting(), 'isTooLong').mockReturnValue(true);
    const message = run(controller, 'bubble');
    isTooLong.mockRestore();
    expect(message, 'Run bubble halfway through merge sort, as if it were too long').toBe(TOO_LONG);
    expect(
      shown(controller),
      'the drawing, data, code, timeline and time after the refusal, as before it'
    ).toEqual(before);
  });
});
