import { gameLinks } from '../support/game-links';
import { GraphPage } from '../support/graph-page';
import { table } from '../support/hash-table-checks';
import { describeSlots } from '../support/hash-table-page';
import { expectHeap, heapLink } from '../support/heap-checks';
import { SHELL_RUNS } from '../support/shell-topics';
import { expect, test } from '../support/test';
import { topicTitles } from '../support/topics';

test.describe('Release with CRUMBS disabled', () => {
  test.afterEach(async ({ page }) => {
    await expect(gameLinks(page), `The release page at ${page.url()} should omit Crumbs links`).toHaveCount(0);
  });

  test('a fresh visit opens the first structure without offering the game', async ({ page, landingPage, visualiser }) => {
    await landingPage.open();
    await expect(gameLinks(page), 'The navigation and hero must omit Crumbs and Play today’s crumb').toHaveCount(0);
    const cards = await landingPage.pickerCardNames();
    expect(cards, 'The picker should offer the visualisers and Debugger without Crumbs').toEqual([
      ...Object.values(topicTitles), 'Debugger',
    ]);
    expect(await landingPage.checkedPickerCards(), 'Only the first visible card should start selected').toEqual([cards[0]]);
    await expect(landingPage.pickerDetailHeading(cards[0]), 'Initial details should match the selection').toBeVisible();
    await landingPage.pickerDetailLink(`Open ${cards[0]}`).click();
    await expect(page, 'The initial action should open Linked Lists without selecting a card').toHaveURL(/\/visualiser\/linked-lists$/);
    await visualiser.waitForTopic('linked-lists');
  });

  test('a direct visit to /crumbs shows the missing page', async ({ page, landingPage }) => {
    await page.goto('/crumbs');
    const message = await landingPage.notFoundMessage();
    expect(message, 'The release 404 page should identify /crumbs as the missing address').toMatch(/404.*\/crumbs/);
    await expect(page, 'A missing /crumbs route should preserve its address').toHaveURL(/\/crumbs$/);
  });

  test('open Graphs from the picker, share an edit and reach the debugger from the header', async ({
    page, landingPage, debuggerPage,
  }) => {
    await landingPage.open();
    await landingPage.openTopic('graphs');
    await expect(page, 'The Graphs picker action should open the editor').toHaveURL(/\/visualiser\/graphs$/);
    const graph = new GraphPage(page);
    await graph.shell.waitForTopic('graphs');
    await graph.clear();
    await graph.checkFrame('Clear should remove the generated graph', [], []);
    await graph.shell.runToEnd('insert', 2);
    await graph.shell.runToEnd('insert', 5);
    await graph.shell.runToEnd('addEdge', 2, 5);
    await graph.checkCircle('The finished graph should connect vertices 2 and 5', [2, 5], ['2-5']);
    await graph.checkShared([2, 5], ['2-5']);
    await expect(gameLinks(page), 'The Graphs header must omit Crumbs').toHaveCount(0);
    await graph.shell.openDebugger();
    await expect(page, 'Debugger in the Graphs header should open /debugger').toHaveURL(/\/debugger$/);
    await expect(debuggerPage.compileButton, 'The debugger should display Compile after leaving Graphs').toBeVisible();
  });

  test('the browser debugger compiles, steps, finishes and restarts hello.c', async ({ debuggerPage }) => {
    const requests = debuggerPage.recordRequests();
    await debuggerPage.openProgram('hello.c');
    // The first Compile can still be waiting for the compiler download on staging.
    await debuggerPage.compileButton.click();
    await expect(debuggerPage.stepForwardButton, 'A cold compile of hello.c should enable stepping')
      .toBeEnabled({ timeout: 60_000 });
    await debuggerPage.stepForward();
    expect(await debuggerPage.currentLine(), 'The first step in hello.c should highlight printf').toBe(4);
    await debuggerPage.runToEnd();
    await expect(debuggerPage.console, 'hello.c should print its greeting').toContainText('hello from structs');
    await expect(debuggerPage.stepForwardButton, 'Finishing hello.c should disable stepping').toBeDisabled();

    await debuggerPage.startSession();
    await debuggerPage.stepForward();
    expect(await debuggerPage.currentLine(), 'Recompiling hello.c should step from printf again').toBe(4);
    expect(requests.filter((request) => /\/dapi(?:[/?#]|$)/.test(request)),
      'Opening and running hello.c twice should never contact the retired debugger server').toEqual([]);
  });

  for (const op of SHELL_RUNS) {
    test(`${op.name} draws the result`, async ({ visualiser }) => {
      await visualiser.open(op.topic, op.data);
      await visualiser.runToEnd(op.command, ...op.args);
      await expect.poll(() => visualiser.values(), {
        message: `${op.name} should draw the final values from left to right`,
      }).toEqual(op.after);
    });
  }

  test('the hash table still probes past a collision', async ({ visualiser, hashTable }) => {
    const context = 'Insert 21 with 10 in bucket 10 should wrap to bucket 0';
    await visualiser.open('hash-tables', [10]);
    await visualiser.runToEnd('insert', 21);
    const end = await hashTable.settled(context);
    expect(describeSlots(end.slots), context).toBe(table({ 0: 21, 10: 10 }));
  });

  test('the max-heap still sifts a new key up', async ({ visualiser, heap }) => {
    const context = 'Insert 45 into [50, 30, 40] should swap 45 with its parent 30';
    await visualiser.open('heaps', heapLink('max', [50, 30, 40]));
    await visualiser.runToEnd('insert', 45);
    expectHeap(await heap.settled(context), [50, 45, 40, 30], context);
  });
});
