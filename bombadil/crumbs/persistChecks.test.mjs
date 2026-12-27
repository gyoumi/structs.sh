// persistChecks.ts (3c.2): pure history builders, corrupt storage fixtures,
// saved-try reader, and UI comparison checks for mid-game/mid-run reload,
// cross-tab sync, QuotaExceededError save-failure alert, and 404/503 recovery.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';

const {
  QUICKSORT_DATE,
  QUICKSORT_GOAL,
  QUICKSORT_GOAL_ARR,
  QUICKSORT_HIGH_ARR,
  QUICKSORT_START,
  YESTERDAY_DATE,
  corruptStorageValue,
  persistStateDifference,
  readSavedTriesCount,
  savedHistoryJson,
  yesterdayCompletedEntry,
} = await import('./persistChecks.ts');

describe('savedHistoryJson, corruptStorageValue and readSavedTriesCount', () => {
  it('builds valid v1 crumbs.history JSON and counts saved tries for a date', () => {
    const yesterday = yesterdayCompletedEntry();
    const raw1 = savedHistoryJson([yesterday]);
    assert.equal(readSavedTriesCount(raw1, QUICKSORT_DATE), 0);
    assert.equal(readSavedTriesCount(raw1, YESTERDAY_DATE), 3);

    const raw2 = savedHistoryJson([
      yesterday,
      {
        date: QUICKSORT_DATE,
        number: 12,
        template: 'quicksort-most-comparisons',
        goal: QUICKSORT_GOAL,
        tries: [
          { arrangement: QUICKSORT_START, score: 30 },
          { arrangement: QUICKSORT_GOAL_ARR, score: 34 },
        ],
      },
    ]);
    assert.equal(readSavedTriesCount(raw2, QUICKSORT_DATE), 2);
    const parsed = JSON.parse(raw2);
    assert.equal(parsed.version, 1);
    assert.equal(parsed.results[QUICKSORT_DATE].completed, false);
    assert.equal(parsed.results[QUICKSORT_DATE].bestScore, 34);
    assert.equal(parsed.results[QUICKSORT_DATE].goalReached, true);
  });

  it('produces unparseable and malformed-schema corrupt storage values', () => {
    const c0 = corruptStorageValue(0);
    const c1 = corruptStorageValue(1);
    assert.throws(() => JSON.parse(c0));
    assert.doesNotThrow(() => JSON.parse(c1));
    assert.equal(readSavedTriesCount(c0, QUICKSORT_DATE), 0);
    assert.equal(readSavedTriesCount(c1, QUICKSORT_DATE), 0);
    assert.equal(readSavedTriesCount(null, QUICKSORT_DATE), 0);
  });
});

describe('persistStateDifference', () => {
  const slotsOf = (values, frozen = false) =>
    values.map((v, i) => ({
      value: String(v),
      disabled: frozen || i === 1 || i === 4 || i === 6,
    }));

  const baseCrumb = (over = {}) =>
    deepFreeze({
      kind: 'crumb',
      slots: slotsOf(QUICKSORT_START),
      chips: ['–', '–', '–'],
      triesLeft: '3',
      scoreLabel: null,
      badge: null,
      streak: null,
      messages: [''],
      alerts: [],
      sharePresent: false,
      runDisabled: false,
      skipDisabled: true,
      liveScore: '0',
      strip: null,
      ...over,
    });

  it('validates 404 unavailable and 503 unreachable recovery notices', () => {
    const notice404 = deepFreeze({
      kind: 'notice',
      text: 'Today’s crumb isn’t ready yet. Check back soon.',
      canRetry: true,
    });
    assert.equal(persistStateDifference({ kind: 'notice', notice: 'unavailable' }, notice404, 1280), null);
    assert.ok(persistStateDifference({ kind: 'notice', notice: 'unreachable' }, notice404, 1280) !== null);
    assert.ok(persistStateDifference({ kind: 'notice', notice: 'unavailable' }, deepFreeze({ ...notice404, canRetry: false }), 1280) !== null);

    const notice503 = deepFreeze({
      kind: 'notice',
      text: 'Can’t reach the crumbs server right now. Check your connection and try again.',
      canRetry: true,
    });
    assert.equal(persistStateDifference({ kind: 'notice', notice: 'unreachable' }, notice503, 390), null);
    assert.ok(persistStateDifference({ kind: 'notice', notice: 'unavailable' }, baseCrumb(), 1280) !== null);
  });

  it('validates restored tries, streak progression, synced note, save-failure alert, and phone strip', () => {
    const t30 = { kind: 'solved', score: 30, goal: false };
    const t34 = { kind: 'solved', score: 34, goal: true };
    const t36 = { kind: 'solved', score: 36, goal: true };

    // Restored after mid-run reload: 2 tries [30, 34 ⭐], 1 day streak, goal nudge.
    const afterMidRun = baseCrumb({
      slots: slotsOf(QUICKSORT_GOAL_ARR),
      chips: ['30', '34 ⭐', '–'],
      triesLeft: '1',
      scoreLabel: 'Score 34',
      badge: 'Goal reached ⭐',
      streak: '1 day 🔥',
      messages: ['Goal reached! Swap and run again to go higher.'],
      liveScore: '34',
      strip: { value: '34', goal: '/ 34', mark: '⭐', comparison: null, left: '1 left' },
    });
    const expMidRun = deepFreeze({
      kind: 'crumb',
      status: 'ready',
      values: QUICKSORT_GOAL_ARR,
      tries: [t30, t34],
      streakDays: 1,
      syncedNote: false,
      saveFailed: false,
    });
    assert.equal(persistStateDifference(expMidRun, afterMidRun, 390), null);

    // Extra try granted after reload (triesLeft: '2' instead of '1') is caught!
    const extraTry = deepFreeze({ ...afterMidRun, triesLeft: '2' });
    assert.match(persistStateDifference(expMidRun, extraTry, 390) ?? '', /Tries left/, `expected Tries left diff, got ${show(extraTry)}`);

    // Cross-tab StorageEvent mid-game sync shows "Updated from another tab.".
    const syncedMid = baseCrumb({
      chips: ['30', '–', '–'],
      triesLeft: '2',
      scoreLabel: 'Score 30',
      messages: ['Updated from another tab.'],
    });
    assert.equal(
      persistStateDifference(
        deepFreeze({ kind: 'crumb', status: 'ready', values: QUICKSORT_START, tries: [t30], streakDays: 0, syncedNote: true, saveFailed: false }),
        syncedMid,
        1280,
      ),
      null,
    );

    // QuotaExceededError save-failure alert shown alongside scored try.
    const quotaFail = baseCrumb({
      chips: ['30', '–', '–'],
      triesLeft: '2',
      scoreLabel: 'Score 30',
      alerts: ['Couldn’t save progress to this browser.'],
    });
    const expQuota = deepFreeze({
      kind: 'crumb',
      status: 'ready',
      values: QUICKSORT_START,
      tries: [t30],
      streakDays: 0,
      syncedNote: false,
      saveFailed: true,
    });
    assert.equal(persistStateDifference(expQuota, quotaFail, 1280), null);
    assert.ok(persistStateDifference(expQuota, deepFreeze({ ...quotaFail, alerts: [] }), 1280) !== null, 'missing save-failure alert must fail');

    // Completed game with 2-day streak and frozen slots.
    const ended = baseCrumb({
      slots: slotsOf(QUICKSORT_HIGH_ARR, true),
      chips: ['30', '34 ⭐', '36 ⭐'],
      triesLeft: '0',
      scoreLabel: 'Highest 36',
      badge: 'Goal reached ⭐',
      streak: '2 days 🔥',
      messages: ['', 'You reached the goal! Your highest score was 36.'],
      sharePresent: true,
      runDisabled: true,
    });
    assert.equal(
      persistStateDifference(
        deepFreeze({ kind: 'crumb', status: 'over', values: QUICKSORT_HIGH_ARR, tries: [t30, t34, t36], streakDays: 2, syncedNote: false, saveFailed: false }),
        ended,
        1280,
      ),
      null,
    );
  });
});
