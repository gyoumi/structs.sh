// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CANVAS_TARGET } from '@/visualiser-src/common/canvasTarget';
import { freshBstProgram, holdBstCompiles } from '@/test/bstOpening';
import { settleLoad } from '@/test/bstStepParity';
import { insertCodeSnippet } from '@/test/handWrittenBst/codeSnippets';
import { stubSvgLayout } from '@/test/svgLayout';

// GraphicalBST.validateOperation while bst.c opens (step 3 in
// docs/structs-compiler.md, "Opening the program"): through
// VisualiserController.doOperation, as the page's Run button calls it. Only
// compiling bst.c is held back (test/bstOpening.ts); the page's modules are
// imported afresh for each test so bstProgram opens again under the hold.

const STILL_LOADING = 'The C code is still loading. Try again in a moment.';
const FAILED = 'Couldn’t load the C code. Try again.';

stubSvgLayout();

const freshCanvas = () => {
  const { container, canvas, code, codeContainer } = DEFAULT_CANVAS_TARGET;
  const id = (selector: string) => selector.replace(/^#/, '');
  document.body.innerHTML = `<div id="${container}"><svg id="${id(canvas)}"></svg></div><svg id="${id(code)}"></svg><div id="${codeContainer}"></div>`;
};

const TREE = [50, 30, 70];
const noop = () => {};

/** The page's modules, afresh, with bst.c held back, and the BST page's controller with TREE loaded. */
const pageWhileOpening = async () => {
  const hold = holdBstCompiles();
  const program = await freshBstProgram();
  const { default: VisualiserController } =
    await import('@/visualiser-src/controller/VisualiserController');
  const { DataStructure } = await import('@/visualiser-src/common/typedefs');
  freshCanvas();
  const controller = new VisualiserController(DataStructure.BINARY_SEARCH_TREE);
  controller.loadData([...TREE]);
  // The load fades in on its own; finished, the drawing stays put while a test waits.
  settleLoad(DEFAULT_CANVAS_TARGET);
  return { hold, program, controller };
};

type Page = Awaited<ReturnType<typeof pageWhileOpening>>;

const drawing = () => document.querySelector(DEFAULT_CANVAS_TARGET.canvas)!.innerHTML;

const lastRun = ({ controller }: Page) => ({
  code: controller.code,
  duration: controller.duration,
  stepTimes: controller.stepTimes,
});

/** Every operation the page offers is refused with `message`, and changes nothing. */
const expectRefused = (page: Page, message: string, state: string) => {
  const { controller } = page;
  const before = { drawing: drawing(), data: controller.data, run: lastRun(page) };
  const runs: [string, string[]][] = [
    ['insert', ['20']],
    ['delete', ['30']],
    ['rotateLeft', ['50']],
    ['rotateRight', ['50']],
    ['inorderTraversal', []],
    ['preorderTraversal', []],
    ['postorderTraversal', []],
  ];
  runs.forEach(([command, args]) => {
    const what = `bst.c ${state}: doOperation('${command}'${args.map((a) => `, '${a}'`).join('')}) on [${TREE}]`;
    expect(
      controller.doOperation(command, noop, ...args),
      `${what}: the message under the boxes`
    ).toBe(message);
    expect(
      { drawing: drawing(), data: controller.data, run: lastRun(page) },
      `${what}: the drawing, the tree's data and the last run (code, duration, step times), as before it`
    ).toEqual(before);
  });
};

/** Once bst.c is open, Run works: insert(20) shows the insert code, plays, and changes the tree. */
const expectRuns = ({ controller }: Page, state: string) => {
  expect(
    controller.doOperation('insert', noop, '20'),
    `${state}: doOperation('insert', '20') on [${TREE}]`
  ).toBe('');
  expect(controller.code, `${state}: the code shown, insert's`).toBe(insertCodeSnippet);
  expect(controller.duration, `${state}: the timeline's duration, something plays`).toBeGreaterThan(
    0
  );
  controller.finish();
  expect(controller.data, `${state}: the tree's data after insert(20)`).toEqual([50, 30, 20, 70]);
};

let held: Page | null = null;
afterEach(() => {
  held?.hold.release();
  held = null;
  vi.resetModules();
});

describe('GraphicalBST.validateOperation while bst.c opens', () => {
  it('opening: draws at once, refuses every operation with "still loading", then runs once open', async () => {
    held = await pageWhileOpening();
    const page = held;
    expect(page.program.bstLoadState(), 'bstLoadState() with compiling bst.c held back').toEqual({
      status: 'opening',
      attempt: 1,
    });
    expect(page.controller.data, `loadData([${TREE}]) while bst.c opens: data`).toEqual(TREE);
    expect(
      document.querySelectorAll(`${DEFAULT_CANVAS_TARGET.canvas} circle`).length,
      `loadData([${TREE}]) while bst.c opens: circles drawn at once`
    ).toBe(TREE.length);
    expectRefused(page, STILL_LOADING, 'opening');
    expect(
      page.program.bstLoadState(),
      'bstLoadState() after refusing while opening: still attempt 1, no new attempt'
    ).toEqual({ status: 'opening', attempt: 1 });
    page.controller.generateDataStructure();
    expect(
      page.controller.data.length,
      'generate while bst.c opens: a tree, drawn without the program'
    ).toBeGreaterThan(0);
    page.controller.loadData([...TREE]);
    page.hold.open(1);
    await page.program.openBst();
    expectRuns(page, 'opened on attempt 1');
  });

  it('failed: refuses with "couldn’t load", starts another attempt, and runs once that opens', async () => {
    held = await pageWhileOpening();
    const page = held;
    await vi.waitFor(() => expect(page.hold.compiles(), 'compiles of bst.c started').toBe(1));
    page.hold.fail(1);
    await vi.waitFor(() =>
      expect(page.program.bstLoadState(), 'bstLoadState() after compiling bst.c failed').toEqual({
        status: 'failed',
        attempt: 1,
      })
    );
    const before = { drawing: drawing(), data: page.controller.data, run: lastRun(page) };
    expect(
      page.controller.doOperation('insert', noop, '20'),
      `bst.c failed to open: doOperation('insert', '20') on [${TREE}], the message under the boxes`
    ).toBe(FAILED);
    expect(
      page.program.bstLoadState(),
      'bstLoadState() right after a refusal in the failed state: another attempt started'
    ).toEqual({ status: 'opening', attempt: 2 });
    expect(
      { drawing: drawing(), data: page.controller.data, run: lastRun(page) },
      'after the refusal: the drawing, data and last run, as before it'
    ).toEqual(before);
    expect(
      page.controller.doOperation('delete', noop, '30'),
      'doOperation while attempt 2 opens: the message under the boxes'
    ).toBe(STILL_LOADING);
    await vi.waitFor(() => expect(page.hold.compiles(), 'compiles of bst.c started').toBe(2));
    page.hold.open(2);
    await page.program.openBst();
    expectRuns(page, 'opened on attempt 2');
  });

  it('failed: every operation is refused the same way', async () => {
    held = await pageWhileOpening();
    const page = held;
    await vi.waitFor(() => expect(page.hold.compiles(), 'compiles of bst.c started').toBe(1));
    page.hold.fail(1);
    await vi.waitFor(() =>
      expect(page.program.bstLoadState().status, 'after compiling bst.c failed').toBe('failed')
    );
    const { controller } = page;
    const before = { drawing: drawing(), data: controller.data, run: lastRun(page) };
    /** Refuses `command` in the failed state of `attempt`, which starts attempt + 1, then fails that too. */
    const refuseThenFailAgain = async (attempt: number, command: string, args: string[]) => {
      await vi.waitFor(() =>
        expect(page.program.bstLoadState(), `before ${command}: failed`).toEqual({
          status: 'failed',
          attempt,
        })
      );
      expect(
        controller.doOperation(command, noop, ...args),
        `bst.c failed to open (attempt ${attempt}): doOperation('${command}'), the message under the boxes`
      ).toBe(FAILED);
      expect(
        { drawing: drawing(), data: controller.data, run: lastRun(page) },
        `bst.c failed to open: after doOperation('${command}'), the drawing, data and last run`
      ).toEqual(before);
      await vi.waitFor(() =>
        expect(page.hold.compiles(), `after ${command}: attempt ${attempt + 1} started`).toBe(
          attempt + 1
        )
      );
      page.hold.fail(attempt + 1);
    };
    await refuseThenFailAgain(1, 'delete', ['30']);
    await refuseThenFailAgain(2, 'rotateLeft', ['50']);
    await refuseThenFailAgain(3, 'preorderTraversal', []);
  });
});
