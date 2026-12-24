// Checkpoint 3a.3 properties for running and scoring today's crumb. Once on
// /crumbs the crumb is shown within 4s; within 1s of each move (a slot click,
// Run, the end of a try, an arrival) the drawings, the readouts and the step
// caption show what the run watch says (runWatch.ts, runChecks.ts), and within
// 2s the slots, the live line, the chips, Tries left, the buttons and the
// score card do; so does the Speed menu (runGuards.ts); no click but a way out
// leaves the page, no alert shows, and something always goes on; a game never
// holds more than three tries, and Tries left never goes up in one; a run
// keeps moving until it ends, in good time at 5×; the controls the player
// needs can be clicked. Each time-limited check is tied to its subject, so a
// new one restarts it. The generator waits while a check is open or a control
// is blocked (runExtractor.ts, waitFor), and waits for a run's steps before it
// skips (runActions.ts), so a page that never matches, a dead control or a run
// that stops fails rather than being moved on from.
import { always, eventually } from '@antithesishq/bombadil';
import { runCell, type RunModel } from './runExtractor.ts';

const model = () => runCell.current;

/** Whenever `differs` holds, it stops within `seconds`, unless the subject `of` changes first. */
const settlesWithin = (seconds: number, of: (m: RunModel) => string | null, differs: (m: RunModel) => boolean) =>
  always(() => {
    const current = model();
    if (!differs(current)) return true;
    const subject = of(current);
    return eventually(() => of(model()) !== subject || !differs(model())).within(seconds, 'seconds');
  });

/** Once a document is on /crumbs, it shows the crumb within 4s: slots, and an answer received since it started. */
export const crumbShown = settlesWithin(4, (m) => m.arrival, (m) => m.watch.status === 'loading');

/** The slots (value, lock icon, disabled, aria-pressed) and the live line match the watch within 2s of each move: they stay frozen until the try is scored, and the first score may wait for the wasm. */
export const editorMatches = settlesWithin(2, (m) => m.move, (m) => m.editorDifference !== null);

/** The drawings, the readouts and the step caption are right for the moment within 1s of each move. */
export const stagesMatch = settlesWithin(1, (m) => m.move, (m) => m.stagesDifference !== null);

/** The chips, Tries left, Run, Skip, Share, Score, badge, reason and message match within 2s of each move, for the same reason. */
export const scoreMatches = settlesWithin(2, (m) => m.move, (m) => m.scoreDifference !== null);

/** At most three chips hold a try, Tries left is 0 to 3, and it never goes up within a game. */
export const triesNeverPast3 = always(() => model().triesWrong === null);

/**
 * While a run is under way its step caption changes, or the run ends, within
 * 10s (a step takes at most about 7s at 1×). The subject is the caption
 * itself, so any change meets it.
 */
export const runMovesOn = settlesWithin(10, (m) => m.progress, (m) => m.progress !== null);

/**
 * A run at 5× ends by itself, or by Skip, within 30s (never upset's). On the
 * crumbs with a telling run (naturalRuns.ts) that fails when the speed is only
 * what the menu says: they take over 45s at 1×.
 */
export const fastRunEnds = settlesWithin(30, (m) => m.fastRun, (m) => m.fastRun !== null);

/**
 * Within 4s: while ready, every free slot, Run and the Speed menu can be clicked; while
 * running, Skip; in a game, Go back or the home link; on /, a landing link.
 * While they cannot, the generator waits (runExtractor.ts, blocked) rather
 * than going another way, so a dead control fails here.
 */
export const controlsReachable = always(() => !model().blocked || eventually(() => !model().blocked).within(4, 'seconds'));

/** The Speed menu opens when clicked and says 5× once that was chosen, 1× until then, within 2s: a run can only end by itself in time at 5×. */
export const speedMatches = settlesWithin(2, (m) => m.speedMove, (m) => m.speedDifference !== null);

/** /crumbs is left only by a way out (Go back, the home link, Back, Forward) and loaded again only by Reload. */
export const staysOnPage = always(() => model().thrownOff === null);

/** No alert: the crumb loaded and its tries can be saved. */
export const noAlerts = always(() => model().alerts.length === 0);

/**
 * Something happens within 15s but during a run: a move, the Speed menu, or
 * leaving and coming back. The generator always finds something to do on a
 * page that works, so a page that brings it to a standstill fails here
 * rather than passing unseen.
 */
export const gameGoesOn = settlesWithin(15, (m) => m.activity, (m) => m.activity !== null);
