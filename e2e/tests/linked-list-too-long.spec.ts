import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { describeListRun, ListPage, restingList, type ListOperation } from '../support/list-runs';

/**
 * A list too long to play an operation on (docs/structs-compiler.md, section 16, "Very long lists"). Deleting the
 * last of 800 nodes walks the whole list, and recording that run in linked_list.c reaches the recorder's size limit
 * (measured in node: about 2.5 s, then `{ sizeLimit: 50000000 }`), so the page refuses it under the operation's
 * boxes and changes nothing else. A search for the head value walks no further than the head, so it still plays.
 *
 * The values are 0 to 99 over and over, `(i * 37) % 100`, so the link can carry them (two digits each).
 */

const VALUES = Array.from({ length: 800 }, (_, i) => (i * 37) % 100);
const TOO_LONG = 'This list is too long to play that. Try a shorter one.';
const DELETE_LAST: ListOperation = { command: 'delete', args: [VALUES.length - 1] };
const SEARCH_HEAD: ListOperation = { command: 'search', args: [VALUES[0]] };

test.describe('a linked list too long to play an operation on', () => {
  test.use({ viewport: WIDE });

  test('deleting the last of 800 nodes is refused with a message and leaves the list, then a search for the head value plays', async ({ page, visualiser }) => {
    test.setTimeout(180_000);
    const list = new ListPage(page, visualiser);
    const ctx = describeListRun(VALUES, DELETE_LAST, ' (800 nodes, 0 to 99 repeating)');
    await list.open(VALUES);
    expect(await visualiser.values(), `${ctx}: opened from the link, the page should draw all 800 values in order`).toEqual(VALUES);

    await visualiser.run(DELETE_LAST.command, ...DELETE_LAST.args);
    await expect
      .poll(() => visualiser.operationError(DELETE_LAST.command), {
        message: `${ctx}: recording it reaches a limit, so the status line under "Delete at index" should say so`,
        timeout: 60_000,
        intervals: [250],
      })
      .toBe(TOO_LONG);
    expect(
      { narration: await visualiser.narration(), ...(await list.playback.state(ctx)), values: await visualiser.values(), drawing: await list.drawing.describedNow() },
      `${ctx} is refused: no operation runs (no narration, Play and "No steps yet") and all 800 nodes stay drawn at rest, in order`,
    ).toEqual({ narration: '', button: 'Play', step: 'No steps yet', values: VALUES, drawing: restingList(VALUES) });

    const searchCtx = `${describeListRun(VALUES, SEARCH_HEAD, ' (800 nodes)')}, after ${DELETE_LAST.command}(${DELETE_LAST.args[0]}) was refused`;
    await list.run(SEARCH_HEAD, searchCtx);
    await list.expectEnded(3, VALUES, `${searchCtx}: the search finds the head at once, so it plays its 3 steps (curr at the head, the head lit, return) to the end`, {
      timeout: 60_000,
    });
    expect(await visualiser.operationError(SEARCH_HEAD.command), `${searchCtx}: the search ran, so no message should show under its box`).toBe('');
  });
});
