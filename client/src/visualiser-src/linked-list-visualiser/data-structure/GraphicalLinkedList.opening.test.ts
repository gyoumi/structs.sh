// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { DEFAULT_CANVAS_TARGET } from '@/visualiser-src/common/canvasTarget';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { settleLoad } from '@/test/bstStepParity';
import { listDrawingOf } from '@/test/listStepParity';
import { appendCodeSnippet } from '@/test/handWrittenList/codeSnippets';
import { stubSvgLayout } from '@/test/svgLayout';

// Opening linked_list.c (step 5d in docs/structs-compiler.md, "Opening the
// program" and "What needs the C and what doesn't"), through
// VisualiserController, as the page's Run, New, Clear, a link and a theme
// switch call it, and as Structs CRUMBS calls runOperations. The page's
// modules are imported afresh for each test, so nothing has opened
// linked_list.c yet.

const FAILED = 'Couldn’t load the C code. Try again.';

const LIST = [10, 20, 30];
const noop = () => {};

stubSvgLayout({ groups: true });

const drawing = () => document.querySelector(DEFAULT_CANVAS_TARGET.canvas)!.innerHTML;

/** The linked list page's controller with `data` loaded, from modules that have just been imported. */
const freshPage = async (data: number[]) => {
  vi.resetModules();
  const { DataStructure } = await import('@/visualiser-src/common/typedefs');
  const { default: VisualiserController } =
    await import('@/visualiser-src/controller/VisualiserController');
  const { container, canvas, code, codeContainer } = DEFAULT_CANVAS_TARGET;
  const id = (selector: string) => selector.replace(/^#/, '');
  document.body.innerHTML = `<div id="${container}"><svg id="${id(canvas)}"></svg></div><svg id="${id(code)}"></svg><div id="${codeContainer}"></div>`;
  const controller = new VisualiserController(DataStructure.LINKED_LISTS);
  controller.loadData([...data]);
  settleLoad(DEFAULT_CANVAS_TARGET);
  return controller;
};

type Controller = Awaited<ReturnType<typeof freshPage>>;

const shown = (controller: Controller) => ({
  drawing: drawing(),
  data: controller.data,
  code: controller.code,
  duration: controller.duration,
  stepTimes: controller.stepTimes,
  time: controller.time,
});

/** Makes `new WebAssembly.Module(...)` throw, as a browser that won't compile linked_list.c does. */
const refuseToCompile = () =>
  vi.spyOn(WebAssembly, 'Module').mockImplementation(function refuse() {
    throw new RangeError('The test refused to compile it.');
  } as unknown as typeof WebAssembly.Module);

/** CRUMBS' Index drift operations, as its stage passes them to runOperations. */
const CRUMB = JSON.stringify([
  { kind: 'delete', index: 0 },
  { kind: 'insert', value: 5, index: 2 },
]);

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  vi.spyOn(console, 'error').mockImplementation(noop);
});

afterEach(() => {
  setCanvasTheme();
  vi.restoreAllMocks();
  vi.resetModules();
});

describe('the first operation on a page', () => {
  it('runs at once, with nothing to wait for first', async () => {
    const controller = await freshPage(LIST);
    expect(
      controller.doOperation('append', noop, '40'),
      `doOperation('append', '40') on [${LIST}], in the same tick as the list is drawn: no message`
    ).toBe('');
    expect(
      controller.code,
      "the code shown, append's as the page showed it, with a semicolon after `curr->next = new_tail`"
    ).toBe(appendCodeSnippet.replace('curr->next = new_tail\n}', 'curr->next = new_tail;\n}'));
    expect(controller.duration, 'the timeline’s duration: something plays').toBeGreaterThan(0);
    controller.finish();
    expect(controller.data, `the list’s data after append(40) on [${LIST}]`).toEqual([...LIST, 40]);
    expect(console.error, 'append(40) that ran: errors logged').not.toHaveBeenCalled();
  });
});

describe('when the browser can’t compile linked_list.c', () => {
  it('refuses the five operations, changes nothing, and tries again on the next Run', async () => {
    const compile = refuseToCompile();
    const controller = await freshPage(LIST);
    expect(controller.data, `loadData([${LIST}]) without the program: data`).toEqual(LIST);
    expect(
      controller.doOperation('runOperations', noop, CRUMB),
      `runOperations(${CRUMB}) on [${LIST}] without the program: no message, it doesn't need the C`
    ).toBe('');
    controller.pause();
    controller.seekTime(Math.round(controller.duration / 2));
    const before = shown(controller);
    expect(
      before.duration,
      `runOperations(${CRUMB}) on [${LIST}]: its timeline, the last animation, which the refused Runs must leave`
    ).toBeGreaterThan(0);
    const runs: [string, string[]][] = [
      ['prepend', ['5']],
      ['append', ['40']],
      ['insert', ['15', '1']],
      ['search', ['20']],
      ['delete', ['1']],
    ];
    runs.forEach(([command, args]) => {
      const what = `linked_list.c can’t compile: doOperation('${command}', [${args}]) on the list runOperations left, paused halfway`;
      expect(
        controller.doOperation(command, noop, ...args),
        `${what}: the message under the boxes`
      ).toBe(FAILED);
      expect(
        shown(controller),
        `${what}: the drawing, data, code, timeline and the time it is paused at, as before`
      ).toEqual(before);
    });
    compile.mockRestore();
    controller.finish();
    const after = controller.data;
    expect(after, `runOperations(${CRUMB}) on [${LIST}], finished: data`).toEqual([20, 30, 5]);
    expect(
      controller.doOperation('append', noop, '40'),
      'doOperation once linked_list.c can compile again: it runs'
    ).toBe('');
    controller.finish();
    expect(controller.data, `the list’s data after append(40) on [${after}]`).toEqual([
      ...after,
      40,
    ]);
  });

  it('gives the message from validateOperation for each of the five, and nothing for runOperations', async () => {
    refuseToCompile();
    vi.resetModules();
    const { default: Fresh } = await import('./GraphicalLinkedList');
    document.body.innerHTML = `<svg id="${DEFAULT_CANVAS_TARGET.canvas.slice(1)}"></svg><svg id="${DEFAULT_CANVAS_TARGET.code.slice(1)}"></svg>`;
    const list = new Fresh();
    list.load([...LIST]);
    const asked = (command: string, args: string[]) =>
      list.validateOperation?.(command, args) ?? 'no validateOperation method';
    expect(
      ['prepend', 'append', 'insert', 'search', 'delete'].map((command) => ({
        command,
        message: asked(command, command === 'insert' ? ['1', '0'] : ['1']),
      })),
      `GraphicalLinkedList.validateOperation(command, args) on [${LIST}] while linked_list.c can’t compile`
    ).toEqual(
      ['prepend', 'append', 'insert', 'search', 'delete'].map((command) => ({
        command,
        message: FAILED,
      }))
    );
    expect(
      asked('runOperations', [CRUMB]),
      `GraphicalLinkedList.validateOperation('runOperations', ...) while linked_list.c can’t compile: no message`
    ).toBe('');
  });
});

describe('what never opens linked_list.c', () => {
  it('loading, New, Clear, sharing and a theme switch', async () => {
    const compile = refuseToCompile();
    const controller = await freshPage(LIST);
    controller.generateDataStructure();
    const generated = controller.data;
    expect(generated.length, 'New: the values generated').toBeGreaterThan(0);
    controller.clearDataStructure();
    expect(controller.data, 'Clear: data').toEqual([]);
    controller.loadData([4, 4, 2]);
    expect(controller.data, 'loadData([4, 4, 2]), as a link loads: data').toEqual([4, 4, 2]);
    const state = controller.snapshotState();
    setCanvasTheme(canvasThemes.dark);
    controller.restoreState(state);
    expect(controller.data, 'restoreState in the dark theme, as a theme switch does: data').toEqual(
      [4, 4, 2]
    );
    expect(
      compile,
      'new WebAssembly.Module(...) calls for New, Clear, loadData, data (what sharing reads), snapshotState and restoreState'
    ).not.toHaveBeenCalled();
    expect(console.error, 'errors logged by any of them').not.toHaveBeenCalled();
  });

  it('runOperations, which runs and plays the same when the C can’t be opened', async () => {
    /** Each step's drawing, from listDrawingOf: svg.js numbers its ids afresh with each import. */
    const everyStep = (controller: Controller) => {
      controller.pause();
      const steps = controller.stepTimes.map((time) => {
        controller.seekTime(time);
        return listDrawingOf(DEFAULT_CANVAS_TARGET);
      });
      controller.finish();
      return { steps, data: controller.data, code: controller.code };
    };
    const free = await freshPage(LIST);
    free.doOperation('runOperations', noop, CRUMB);
    const timeline = { stepTimes: free.stepTimes, duration: free.duration };
    const played = everyStep(free);

    const compile = refuseToCompile();
    const refused = await freshPage(LIST);
    expect(
      refused.doOperation('runOperations', noop, CRUMB),
      `runOperations(${CRUMB}) on [${LIST}] while linked_list.c can’t compile: no message`
    ).toBe('');
    expect(
      { stepTimes: refused.stepTimes, duration: refused.duration },
      `runOperations(${CRUMB}) on [${LIST}]: its step times and duration while linked_list.c can’t compile, against a page where nothing stops it`
    ).toEqual(timeline);
    expect(
      everyStep(refused),
      `runOperations(${CRUMB}) on [${LIST}]: what is drawn at the end of each step, then data and code, while linked_list.c can’t compile, against a page where nothing stops it`
    ).toEqual(played);
    expect(compile, 'new WebAssembly.Module(...) calls for runOperations').not.toHaveBeenCalled();
  });
});
