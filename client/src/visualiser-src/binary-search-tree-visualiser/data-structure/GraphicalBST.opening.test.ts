// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CANVAS_TARGET } from '@/visualiser-src/common/canvasTarget';
import { settleLoad } from '@/test/bstStepParity';
import { insertCodeSnippet } from '@/test/handWrittenBst/codeSnippets';
import { stubSvgLayout } from '@/test/svgLayout';

// Opening bst.c (step 3 in docs/structs-compiler.md, "Opening the program"),
// through VisualiserController.doOperation, as the page's Run button and
// Structs CRUMBS call it. The page's modules are imported afresh for each
// test, so nothing has opened bst.c yet.

const FAILED = 'Couldn’t load the C code. Try again.';

const REFUSED = 'The test refused to compile it.';

const TREE = [50, 30, 70];
const noop = () => {};

stubSvgLayout();

const drawing = () => document.querySelector(DEFAULT_CANVAS_TARGET.canvas)!.innerHTML;

/** The BST page's controller with `data` loaded, from modules that have just been imported. */
const freshPage = async (data: number[]) => {
  vi.resetModules();
  const { DataStructure } = await import('@/visualiser-src/common/typedefs');
  const { default: VisualiserController } =
    await import('@/visualiser-src/controller/VisualiserController');
  const { container, canvas, code, codeContainer } = DEFAULT_CANVAS_TARGET;
  const id = (selector: string) => selector.replace(/^#/, '');
  document.body.innerHTML = `<div id="${container}"><svg id="${id(canvas)}"></svg></div><svg id="${id(code)}"></svg><div id="${codeContainer}"></div>`;
  const controller = new VisualiserController(DataStructure.BINARY_SEARCH_TREE);
  controller.loadData([...data]);
  settleLoad(DEFAULT_CANVAS_TARGET);
  return controller;
};

class RefusedModule {
  constructor() {
    throw new RangeError(REFUSED);
  }
}

type Controller = Awaited<ReturnType<typeof freshPage>>;

const shown = (controller: Controller) => ({
  drawing: drawing(),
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

describe('the first operation on a page', () => {
  it('runs at once, with nothing to wait for first', async () => {
    const controller = await freshPage(TREE);
    expect(
      controller.doOperation('insert', noop, '20'),
      `doOperation('insert', '20') on [${TREE}], in the same tick as the tree is drawn: no message`
    ).toBe('');
    expect(controller.code, 'the code shown, insert’s').toBe(insertCodeSnippet);
    expect(controller.duration, 'the timeline’s duration: something plays').toBeGreaterThan(0);
    controller.finish();
    expect(controller.data, `the tree’s data after insert(20) on [${TREE}]`).toEqual([
      50, 30, 20, 70,
    ]);
    expect(console.error, 'insert(20) that ran: errors logged').not.toHaveBeenCalled();
  });

  it('runs insertAll at once, as Structs CRUMBS restores a saved try when it loads', async () => {
    const controller = await freshPage([]);
    expect(
      controller.doOperation('insertAll', noop, '3,1,2'),
      "doOperation('insertAll', '3,1,2') on an empty tree, in the same tick as it is drawn: no message, or the restored try is never drawn"
    ).toBe('');
    controller.finish();
    expect(controller.data, 'the tree’s data after insertAll([3, 1, 2])').toEqual([3, 1, 2]);
  });
});

describe('when the browser can’t compile bst.c', () => {
  it('draws the tree, refuses to run, changes nothing, and tries again on the next Run', async () => {
    const compile = vi.spyOn(WebAssembly, 'Module').mockImplementation(RefusedModule);
    const controller = await freshPage(TREE);
    expect(controller.data, `loadData([${TREE}]) without the program: data`).toEqual(TREE);
    const before = shown(controller);
    const runs: [string, string[]][] = [
      ['insert', ['20']],
      ['delete', ['30']],
      ['rotateLeft', ['50']],
      ['rotateRight', ['50']],
      ['inorderTraversal', []],
      ['preorderTraversal', []],
      ['postorderTraversal', []],
      ['insertAll', ['1,2']],
    ];
    runs.forEach(([command, args]) => {
      const what = `bst.c can’t compile: doOperation('${command}', [${args}]) on [${TREE}]`;
      expect(
        controller.doOperation(command, noop, ...args),
        `${what}: the message under the boxes`
      ).toBe(FAILED);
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
      controller.doOperation('insert', noop, '20'),
      'doOperation once bst.c can compile again: it runs'
    ).toBe('');
    controller.finish();
    expect(controller.data, `the tree’s data after insert(20) on [${TREE}]`).toEqual([
      50, 30, 20, 70,
    ]);
  });
});
