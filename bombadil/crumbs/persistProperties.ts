// Checkpoint 3c.2 properties for localStorage persistence, mid-game/mid-run
// reloads, cross-tab sync, storage failure alerts, and 404/503 API recovery.
import { always, eventually } from '@antithesishq/bombadil';
import { persistCell } from './persistExtractor.ts';
import { settlesWithinOf } from './runRules.ts';

const model = () => persistCell.current;
const settlesWithin = settlesWithinOf(model);

/** Once on /crumbs or after Try again, the expected crumb or notice loads within 4s. */
export const crumbShown = settlesWithin(4, (m) => m.arrival, (m) => m.loading);

/** Restored tries, streak, slots, messages, save-failure alert, notices, and phone strip match within 2s. */
export const stateMatches = settlesWithin(2, (m) => m.move, (m) => m.stateDifference !== null);

/** Pressing Run persists the held try to localStorage within 3s while the run is still active (anti-cheat). */
export const heldTrySaved = settlesWithin(
  3,
  (m) => m.expectHeldRun,
  (m) => m.expectHeldRun !== null && m.savedTriesCount < m.expectHeldCount,
);

/** At most 3 chips hold a try, Tries left stays in 0..3 and never increases within an arrival. */
export const triesNeverPast3 = always(() => model().triesWrong === null);

/** While a run animates, its step caption advances or the run ends within 10s. */
export const runMovesOn = settlesWithin(10, (m) => m.progress, (m) => m.progress !== null);

/** Every started run finishes animating and scoring within 30s. */
export const runCompletes = settlesWithin(30, (m) => m.activeRun, (m) => m.activeRun !== null);

/** Clicking Skip ends the active animation within 3s. */
export const skipCompletes = settlesWithin(3, (m) => m.skipPending, (m) => m.skipPending !== null);

/** Required header and scenario controls (Try again, Skip) stay reachable within 4s. */
export const controlsReachable = always(() => !model().blocked || eventually(() => !model().blocked).within(4, 'seconds'));

/** Never unexpectedly leaves /crumbs. */
export const staysOnPage = always(() => model().thrownOff === null);

/** Exploration continues without stalling outside runs. */
export const gameGoesOn = settlesWithin(15, (m) => m.activity, (m) => m.activity !== null);

/** Gutter wheel turns scroll the page within 1s on a phone. */
export const pageScrolls = settlesWithin(1, (m) => m.scrollAsk, (m) => m.scrollStuck);

/** Within 2s of Run on a phone (scoped to the active run via runScroll), the runner is in view. */
export const runShown = settlesWithin(2, (m) => m.runScroll, (m) => m.runScroll !== null && m.runnerDifference !== null);
