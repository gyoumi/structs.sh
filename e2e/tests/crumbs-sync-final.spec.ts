import { test, expect } from '../support/test';
import { CRUMBS_12 } from '../support/crumbs-fixtures';
import type { DatedCrumb } from '../support/crumbs-history';
import { CrumbsReadouts } from '../support/crumbs-readouts';
import { CrumbsTab, expectRecorded, openTab, withoutBroadcastChannel } from '../support/crumbs-tabs';

/**
 * B66: when another tab uses the last try and this tab hears of it from `localStorage` alone (no
 * BroadcastChannel), this tab shows the final try's run ended on the stage, as reloading a finished game does.
 * Before the fix it drew the final arrangement's starting values with no run, so the counters, and on a phone the
 * strip above the array, read 0 instead of the last try's score.
 *
 * Both tabs are pages of one Playwright browser context, so they share localStorage as real tabs do.
 */

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;
const DATE = '2026-12-21';
const QUICKSORT_DAY: DatedCrumb = { ...CRUMBS_12.crumb, date: DATE };

test.describe('crumbs: a game another tab finished, seen from storage on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('the strip shows the last try\'s score, not 0, and Replay plays the final try again (B66)', async ({ page }) => {
    const { goal, lowFromGoal, thirdFromLow } = CRUMBS_12;
    const ctx = `${CRUMBS_12.name} dated ${DATE} at 390x844 touch, BroadcastChannel unavailable, tab A plays all 3 tries (${goal.count}, ${lowFromGoal.count}, then ${fmt(thirdFromLow.values)} for ${thirdFromLow.count}) with Skip`;
    await withoutBroadcastChannel(page.context());
    const a = new CrumbsTab(page, 'tab A');
    await a.crumbs.serve(QUICKSORT_DAY);
    await a.open(ctx);
    const b = await openTab(page.context(), QUICKSORT_DAY, 'tab B', ctx);
    const strip = new CrumbsReadouts(b.page);
    await b.history.expectNoBroadcastChannel(`${ctx} (tab B)`);
    const before = await strip.readPhoneStrip(`${ctx}, tab B before any try`);
    expect({ shown: before.shown, count: before.count, left: before.left }, `${ctx}: test setup: tab B's phone strip should start at 0 with 3 tries left`).toEqual({
      shown: true,
      count: '0',
      left: '3 left',
    });

    for (const [i, { swap }] of [goal, lowFromGoal, thirdFromLow].entries()) {
      await a.crumbs.swap(swap[0], swap[1]);
      await a.crumbs.run();
      await a.crumbs.skip(`${ctx}, try ${i + 1}`);
    }
    const doneCtx = `${ctx}, after tab A finished try 3`;
    await expectRecorded(b, DATE, 3, doneCtx);
    await b.crumbs.expectStatusNumber('Tries left', 0, `${doneCtx}: test setup: tab B should end from storage`);

    await expect
      .poll(
        async () => {
          const { shown, count } = await strip.readPhoneStrip(`${doneCtx} (tab B)`);
          return { shown, count };
        },
        { message: `${doneCtx}: tab B's phone strip should show the final try's ${thirdFromLow.count}, as after a reload, not 0 (B66)` },
      )
      .toEqual({ shown: true, count: String(thirdFromLow.count) });
    await b.crumbs.expectStatusNumber('Comparisons', thirdFromLow.count, `${doneCtx}: tab B's Comparisons should show the final try's ${thirdFromLow.count}, not 0 (B66)`);
    await expect
      .poll(
        async () => {
          const play = await b.crumbs.transport.playButton();
          const progress = await b.crumbs.roundedProgress(doneCtx);
          return `${play?.name ?? 'none'}(${play?.enabled ? 'enabled' : 'disabled'}) at Animation progress ${progress}`;
        },
        { message: `${doneCtx}: tab B should show the final try's run ended: Replay enabled at Animation progress 100 (B66)` },
      )
      .toBe('Replay(enabled) at Animation progress 100');

    const replayCtx = `${doneCtx}, then Replay in tab B`;
    await b.crumbs.transport.replay();
    await expect
      .poll(() => b.crumbs.roundedProgress(replayCtx), { message: `${replayCtx}: Replay should restart the final try's run (Animation progress below 100)` })
      .toBeLessThan(100);
    await b.crumbs.transport.skipToEnd(`${replayCtx} (tab B)`);
    await b.crumbs.expectStatusNumber('Comparisons', thirdFromLow.count, `${replayCtx}, then Skip to the end: tab B's Comparisons should end at the final try's ${thirdFromLow.count} again`);
    await expect
      .poll(async () => (await strip.readPhoneStrip(`${replayCtx} (tab B)`)).count, {
        message: `${replayCtx}, then Skip to the end: tab B's phone strip should show ${thirdFromLow.count} again`,
      })
      .toBe(String(thirdFromLow.count));
    await expectRecorded(b, DATE, 3, `${replayCtx}: replaying should not record another try`);
  });
});
