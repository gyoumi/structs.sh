// persistWatch.ts (3c.2): pure discriminated-union reducer tracking expected
// persistence, reload restoration, cross-tab sync, storage failure, and API
// recovery state across reloads and actions.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze } from './crumbsTestKit.mjs';

const { QUICKSORT_GOAL_ARR, QUICKSORT_HIGH_ARR, QUICKSORT_START } = await import('./persistChecks.ts');
const {
  AWAY_PERSIST,
  expectedPersistView,
  persistWatchMove,
  persistWatchTransition,
} = await import('./persistWatch.ts');

const run = (start, events) => events.reduce((s, e) => persistWatchTransition(deepFreeze(s), deepFreeze(e)), start);

describe('persistWatchTransition: reload restoration & streak', () => {
  it('preserves tries and 1-day -> 2-day streak across mid-game and mid-run reloads', () => {
    const loaded = run(AWAY_PERSIST, [
      { type: 'arrived', arrival: '1:1' },
      { type: 'shownCrumb', restoredTries: [], streakDays: 1, values: QUICKSORT_START },
    ]);
    assert.equal(loaded.status, 'ready');
    assert.equal(expectedPersistView(loaded)?.kind, 'crumb');

    // Try 1 runs, skips, scores (30).
    const afterT1 = run(loaded, [
      { type: 'run', score: 30, goal: false, expectSaved: true },
      { type: 'skip' },
      { type: 'animationDone' },
      { type: 'scored' },
    ]);
    assert.equal(afterT1.status, 'ready');
    assert.equal(afterT1.tries.length, 1);

    // Mid-game reload restores try 1 and streak 1 without granting extra tries.
    const reloaded1 = run(afterT1, [
      { type: 'arrived', arrival: '2:2' },
      { type: 'shownCrumb', restoredTries: [{ kind: 'solved', score: 30, goal: false }], streakDays: 1, values: QUICKSORT_START },
    ]);
    assert.equal(reloaded1.status, 'ready');
    assert.equal(reloaded1.tries.length, 1);
    assert.equal(reloaded1.streakDays, 1);

    // Swap 2 <-> 7, start Try 2 (34 ⭐), reload MID-RUN -> restored [30, 34 ⭐]!
    const midRun = run(reloaded1, [
      { type: 'swap', a: 2, b: 7 },
      { type: 'run', score: 34, goal: true, expectSaved: true },
    ]);
    assert.equal(midRun.status, 'running');
    assert.equal(midRun.expectHeldCount, 2);

    const reloadedMidRun = run(midRun, [
      { type: 'arrived', arrival: '3:3' },
      {
        type: 'shownCrumb',
        restoredTries: [
          { kind: 'solved', score: 30, goal: false },
          { kind: 'solved', score: 34, goal: true },
        ],
        streakDays: 1,
        values: QUICKSORT_GOAL_ARR,
      },
    ]);
    assert.equal(reloadedMidRun.status, 'ready');
    assert.equal(reloadedMidRun.tries.length, 2);
    assert.deepEqual(reloadedMidRun.values, QUICKSORT_GOAL_ARR);

    // Try 3 completes -> status over, streak bumps 1 -> 2!
    const over = run(reloadedMidRun, [
      { type: 'run', score: 34, goal: true, expectSaved: true },
      { type: 'scored' },
    ]);
    assert.equal(over.status, 'over');
    assert.equal(over.streakDays, 2);
    assert.equal(persistWatchMove(over), '3:3:3');
  });
});

describe('persistWatchTransition: cross-tab sync, quota alert, and 404/503 recovery', () => {
  it('handles StorageEvent sync (mid-game + ended) and BroadcastChannel follow + result', () => {
    const ready = run(AWAY_PERSIST, [
      { type: 'arrived', arrival: '10:1' },
      { type: 'shownCrumb', restoredTries: [], streakDays: 0, values: QUICKSORT_START },
    ]);
    const synced1 = persistWatchTransition(deepFreeze(ready), {
      type: 'externalSync',
      tries: [{ kind: 'solved', score: 30, goal: false }],
      values: QUICKSORT_START,
    });
    assert.equal(synced1.status, 'ready');
    assert.equal(synced1.syncedNote, true);
    assert.equal(synced1.tries.length, 1);

    const syncedOver = persistWatchTransition(deepFreeze(synced1), {
      type: 'externalSync',
      tries: [
        { kind: 'solved', score: 30, goal: false },
        { kind: 'solved', score: 34, goal: true },
        { kind: 'solved', score: 36, goal: true },
      ],
      values: QUICKSORT_HIGH_ARR,
    });
    assert.equal(syncedOver.status, 'over');
    assert.deepEqual(syncedOver.values, QUICKSORT_HIGH_ARR);

    // BroadcastChannel follow -> running -> scored.
    const followed = run(ready, [
      { type: 'followed', values: QUICKSORT_GOAL_ARR, score: 34, goal: true },
      { type: 'scored' },
    ]);
    assert.equal(followed.status, 'ready');
    assert.equal(followed.tries.length, 1);
    assert.equal(followed.tries[0].score, 34);
    assert.deepEqual(followed.values, QUICKSORT_GOAL_ARR);
  });

  it('tracks QuotaExceededError save-failure alert and 404/503 notice -> Try again recovery', () => {
    const ready = run(AWAY_PERSIST, [
      { type: 'arrived', arrival: '20:1' },
      { type: 'shownCrumb', restoredTries: [], streakDays: 0, values: QUICKSORT_START },
    ]);
    const failedSave = run(ready, [
      { type: 'setStorageFailing', failing: true },
      { type: 'run', score: 30, goal: false, expectSaved: false },
      { type: 'scored' },
    ]);
    assert.equal(failedSave.status, 'ready');
    assert.equal(failedSave.saveFailed, true);
    assert.equal(failedSave.tries.length, 1);

    const notice404 = run(AWAY_PERSIST, [
      { type: 'arrived', arrival: '30:1' },
      { type: 'shownNotice', notice: 'unavailable' },
    ]);
    assert.deepEqual(expectedPersistView(notice404), { kind: 'notice', notice: 'unavailable' });

    const retrying = persistWatchTransition(deepFreeze(notice404), { type: 'retrying' });
    assert.equal(retrying.status, 'loading');
    const recovered = persistWatchTransition(deepFreeze(retrying), {
      type: 'shownCrumb',
      restoredTries: [],
      streakDays: 0,
      values: QUICKSORT_START,
    });
    assert.equal(recovered.status, 'ready');
    assert.equal(expectedPersistView(recovered)?.kind, 'crumb');
  });
});
