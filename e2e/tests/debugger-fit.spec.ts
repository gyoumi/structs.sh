// B50: locked, the debugger's drawing shows all of itself, zoomed out as far as
// it must (never past 100% in, never below 25%), and the percent label says
// how far. long_list.c prepends 3 nodes before line 18 and 9 before line 20;
// the list is drawn in a row, 204 apart, with "list" under the first node. No
// program here has a tree too big for 100%, so the trees are checked where
// they're near its edge; drawnArea.test.ts and homeView.test.ts zoom out on trees.
import { MobileDebugger } from '../support/debugger-mobile';
import type { DebuggerPage } from '../support/debugger-page';
import { drawingFit, settledDrawingView } from '../support/debugger-fit';
import { drawingSize, drawingView, unlockDrawing, wheelDrawing } from '../support/debugger-pan';
import { expect, test } from '../support/test';

const THREE = ['1', '2', '3'];
const NINE = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

async function openLongList(debuggerPage: DebuggerPage, line: 18 | 20, mobile?: MobileDebugger) {
  await debuggerPage.openProgram('long_list.c');
  await mobile?.select('Diagram');
  await debuggerPage.startSession();
  await debuggerPage.stepUntilLine(line, 150);
  const values = line === 18 ? THREE : NINE;
  expect((await debuggerPage.settledCircles()).nodes, `long_list.c line ${line} should draw the nodes ${values.join(', ')}`)
    .toEqual(values);
  return values;
}

/** The arrows of a list drawn in this order, as drawingFit names them. */
const arrowsAlong = (values: string[]) => values.slice(1).map((value, i) => `arrow ${values[i]}->${value}`);

/** Waits until the view is at rest with every node in `values` and every one of `others` (names, arrows) seen and inside the svg. */
async function expectWholeDrawing(debuggerPage: DebuggerPage, values: string[], others: string[], context: string) {
  const wanted = [...values.map((value) => `node ${value}`), ...others];
  await settledDrawingView(debuggerPage);
  await expect.poll(async () => {
    const { seen, outside } = await drawingFit(debuggerPage);
    return { missing: wanted.filter((part) => !seen.includes(part)), outside: outside.filter((part) => wanted.includes(part)) };
  }, {
    message: `${context}: locked, ${wanted.join(', ')} should all be drawn inside the svg once the 1.25s glide ends`,
    timeout: 10_000,
  }).toEqual({ missing: [], outside: [] });
}

/** The scale the viewBox is at: its width at 100% is 2 * max(svg width, 500). */
async function viewScale(debuggerPage: DebuggerPage, width: number) {
  const pane = await drawingSize(debuggerPage);
  return (100 * 2 * Math.max(pane.width, 500)) / width;
}

test.describe('1280x800 debugger drawing fit', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('nine nodes are all in view, zoomed out below 100%', async ({ debuggerPage }) => {
    const values = await openLongList(debuggerPage, 20);
    const context = '1280x800, long_list.c line 20 with nine nodes';
    await expectWholeDrawing(debuggerPage, values, ['list', ...arrowsAlong([...values].reverse())], context);
    const view = await settledDrawingView(debuggerPage);
    const percent = Number.parseInt(view.zoom, 10);
    expect(percent, `${context}: the label ${view.zoom} should show the drawing zoomed out below 100%`).toBeLessThan(100);
    expect(percent, `${context}: the label ${view.zoom} should not go below the 25% limit`).toBeGreaterThanOrEqual(25);
    const scale = await viewScale(debuggerPage, view.width);
    expect(view.zoom, `${context}: the label should be the rounded scale of the ${view.width.toFixed(1)}-wide viewBox, ${scale.toFixed(2)}%`)
      .toBe(`${Math.round(scale)}%`);
  });

  test('three nodes fit at 100%', async ({ debuggerPage }) => {
    const values = await openLongList(debuggerPage, 18);
    const context = '1280x800, long_list.c line 18 with three nodes';
    await expectWholeDrawing(debuggerPage, values, ['list', ...arrowsAlong([...values].reverse())], context);
    const view = await settledDrawingView(debuggerPage);
    expect(view.zoom, `${context}: a drawing that fits should be shown at 100%`).toBe('100%');
    expect(await viewScale(debuggerPage, view.width), `${context}: the viewBox should be at 100% too`).toBeCloseTo(100, 6);
  });

  test('unlocking keeps the view and label, and one wheel notch in zooms by 1.045 from there', async ({ debuggerPage }) => {
    const values = await openLongList(debuggerPage, 20);
    const context = '1280x800, long_list.c line 20 with nine nodes';
    await expectWholeDrawing(debuggerPage, values, ['list', ...arrowsAlong([...values].reverse())], context);
    const home = await settledDrawingView(debuggerPage);
    await unlockDrawing(debuggerPage);
    expect(await drawingView(debuggerPage), `${context}: unlocking at ${home.zoom} should leave the viewBox and label as they were`)
      .toEqual(home);

    const scale = (await viewScale(debuggerPage, home.width)) * 1.045;
    await wheelDrawing(debuggerPage, 0, -100);
    const width = home.width / 1.045;
    const height = home.height / 1.045;
    await expect.poll(() => drawingView(debuggerPage), {
      message: `${context}: one wheel notch in from ${home.zoom} should give ${scale.toFixed(2)}%, the viewBox divided by 1.045 round the same centre`,
    }).toEqual({
      x: expect.closeTo(home.x + (home.width - width) / 2, 1),
      y: expect.closeTo(home.y + (home.height - height) / 2, 1),
      width: expect.closeTo(width, 1),
      height: expect.closeTo(height, 1),
      zoom: `${Math.round(scale)}%`,
    });
  });
});

test.describe('1280x800 debugger drawing fit: arrows and trees', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('rows joining from below are all in view with their names and arrows, zoomed out below 100%', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('shared_next_lists.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(23, 150);
    const context = '1280x800, shared_next_lists.c line 23, 4 -> 2 -> 5 with 6, 1 and 3 joining from below, and 8 -> 9';
    await expectWholeDrawing(debuggerPage, ['1', '2', '3', '4', '5', '6', '8', '9'],
      ['tail', 'a', 'b', 'c', 'd', 'e', 'other', ...arrowsAlong(['4', '2', '5']), 'arrow 6->2', 'arrow 1->5', 'arrow 3->5', 'arrow 8->9'], context);
    const view = await settledDrawingView(debuggerPage);
    expect(Number.parseInt(view.zoom, 10), `${context}: the label ${view.zoom} should show the drawing zoomed out below 100%`).toBeLessThan(100);
  });

  test('the arrow back of a circular list is in view', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('circular_list.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(23, 150);
    await expectWholeDrawing(debuggerPage, ['1', '2', '3', '8'], ['list', 'last', 'alone', ...arrowsAlong(['1', '2', '3', '1'])],
      '1280x800, circular_list.c line 23, the circle 1 -> 2 -> 3 -> 1 beside 8');
  });

  test('a tree above two rows of a list moves the view off the middle of its nodes to show every name', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('tree_and_list.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(39, 150);
    await debuggerPage.stepUntilLine(28, 150);
    const context = '1280x800, tree_and_list.c the second time on line 28, 20 over 10 and 30 above 3 and the new node';
    await expectWholeDrawing(debuggerPage, ['10', '20', '30', '3', '??'], ['head', 'n', 'arrow 20->10', 'arrow 20->30'], context);
    const view = await settledDrawingView(debuggerPage);
    expect(view.zoom, `${context}: about 980 units high, it should just fit the 1000 shown at 100%`).toBe('100%');
  });
});

test.describe('phone debugger drawing fit', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('a tree with long names is all in view', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('tree_names.c');
    await new MobileDebugger(debuggerPage).select('Diagram');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(29, 150);
    await expectWholeDrawing(debuggerPage, ['50', '30', '70'],
      ['root', 'current_node', 'parent_of_new', 'p', 'rightmost_pointer', 'arrow 50->30', 'arrow 50->70'],
      '390x844 phone, tree_names.c line 29, 50 over 30 and 70 with five names');
  });

  test('nine nodes are all in view', async ({ debuggerPage }) => {
    const values = await openLongList(debuggerPage, 20, new MobileDebugger(debuggerPage));
    const context = '390x844 phone, long_list.c line 20 with nine nodes';
    await expectWholeDrawing(debuggerPage, values, arrowsAlong([...values].reverse()), context);
    const view = await settledDrawingView(debuggerPage);
    expect(Number.parseInt(view.zoom, 10), `${context}: the label ${view.zoom} should show the drawing zoomed out below 100%`).toBeLessThan(100);
  });
});
