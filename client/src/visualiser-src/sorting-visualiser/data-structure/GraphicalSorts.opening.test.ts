// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CANVAS_TARGET } from '@/visualiser-src/common/canvasTarget';
import { sortDrawingOf } from '@/test/sortStage';
import { settleLoad } from '@/test/stages';
import { stubSvgLayout } from '@/test/svgLayout';

// Opening sorting.c (step 8c, section 24 of docs/structs-compiler.md) through
// VisualiserController, as the page's Run, New, Clear and a link call it. The
// page's modules are imported afresh for each test, so nothing has opened
// sorting.c yet.

const FAILED = 'Couldn’t load the C code. Try again.';
const REFUSED = 'The test refused to compile it.';

const DATA = [30, 10, 20];
const SORTS = ['bubble', 'insertion', 'selection', 'merge', 'quick'];
const noop = () => {};

stubSvgLayout();

/** The sorting page's controller with `data` loaded, from modules that have just been imported. */
const freshPage = async (data: number[]) => {
  vi.resetModules();
  const { DataStructure } = await import('@/visualiser-src/common/typedefs');
  const { default: VisualiserController } =
    await import('@/visualiser-src/controller/VisualiserController');
  const { container, canvas, code, codeContainer } = DEFAULT_CANVAS_TARGET;
  const id = (selector: string) => selector.replace(/^#/, '');
  document.body.innerHTML = `<div id="${container}"><svg id="${id(canvas)}"></svg></div><svg id="${id(code)}"></svg><div id="${codeContainer}"></div>`;
  const controller = new VisualiserController(DataStructure.SORTING);
  controller.loadData([...data]);
  settleLoad(DEFAULT_CANVAS_TARGET);
  return controller;
};

class RefusedModule {
  constructor() {
    throw new RangeError(REFUSED);
  }
}

/** Makes `new WebAssembly.Module(...)` throw, as a browser that won't compile sorting.c does. */
const refuseToCompile = () => vi.spyOn(WebAssembly, 'Module').mockImplementation(RefusedModule);

type Controller = Awaited<ReturnType<typeof freshPage>>;

const shown = (controller: Controller) => ({
  drawing: sortDrawingOf(DEFAULT_CANVAS_TARGET),
  data: controller.data,
  code: controller.code,
  duration: controller.duration,
  stepTimes: controller.stepTimes,
});

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(noop);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

describe('the first sort on a page', () => {
  it('runs at once, with nothing to wait for first', async () => {
    const controller = await freshPage(DATA);
    expect(
      controller.doOperation('quick', noop),
      `doOperation('quick') on [${DATA}], in the same tick as the bars are drawn: no message`
    ).toBe('');
    expect(controller.code, 'the code shown, quicksort’s').toMatch(/^void quicksort\(/);
    expect(controller.duration, 'the timeline’s duration: something plays').toBeGreaterThan(0);
    controller.finish();
    expect(controller.data, `the data after quick on [${DATA}]`).toEqual([10, 20, 30]);
    expect(console.error, 'quick sort that ran: errors logged').not.toHaveBeenCalled();
  });
});

describe('when the browser can’t compile sorting.c', () => {
  it('refuses every sort, changes nothing, and tries again on the next Run', async () => {
    const compile = refuseToCompile();
    const controller = await freshPage(DATA);
    expect(controller.data, `loadData([${DATA}]) without the program: data`).toEqual(DATA);
    const before = shown(controller);
    SORTS.forEach((sort) => {
      const what = `sorting.c can’t compile: doOperation('${sort}') on [${DATA}]`;
      expect(controller.doOperation(sort, noop), `${what}: the message`).toBe(FAILED);
      expect(shown(controller), `${what}: the drawing, data, code and timeline as before`).toEqual(
        before
      );
      expect(
        console.error,
        `${what}: the reason, logged for whoever looks`
      ).toHaveBeenLastCalledWith(expect.objectContaining({ message: REFUSED }));
    });
    compile.mockRestore();
    expect(
      controller.doOperation('merge', noop),
      'doOperation once sorting.c can compile again: it runs'
    ).toBe('');
    controller.finish();
    expect(controller.data, `the data after merge on [${DATA}]`).toEqual([10, 20, 30]);
  });

  it('still adds, removes, generates, clears and loads values, without trying to open it', async () => {
    const compile = refuseToCompile();
    const controller = await freshPage(DATA);
    expect(
      controller.doOperation('append', noop, '5 15'),
      `Add 5 15 to [${DATA}] while sorting.c can’t compile: no message`
    ).toBe('');
    expect(controller.data, `the data after adding 5 15 to [${DATA}]`).toEqual([...DATA, 5, 15]);
    expect(
      controller.doOperation('delete', noop, '10 5'),
      'Remove 10 5 while sorting.c can’t compile: no message'
    ).toBe('');
    expect(controller.data, 'the data after removing 10 5').toEqual([30, 20, 15]);
    controller.generateDataStructure();
    expect(controller.data.length, 'New: how many values').toBeGreaterThan(0);
    controller.clearDataStructure();
    expect(controller.data, 'Clear: data').toEqual([]);
    controller.loadData([4, 4, 2]);
    expect(controller.data, 'loadData([4, 4, 2]), as a link loads: data').toEqual([4, 4, 2]);
    expect(compile, 'new WebAssembly.Module(...) calls for all of them').not.toHaveBeenCalled();
    expect(console.error, 'errors logged by any of them').not.toHaveBeenCalled();
  });
});
