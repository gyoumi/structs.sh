// Bombadil extraction for the end of today's crumb (3a.4): the run model
// (runReader.ts), with the games that come back over taken from the spec's
// own days, and the end: the score card's last words, the streak badge, and
// Share with the clipboard's stand-in (endChecks.ts, shareWatch.ts). The
// days live in sessionStorage under a key of ours (endCustom.ts, DAYS_KEY),
// written when a game ends; the client's own record is never read. The
// streak is checked against the days as the page read them: when its crumb
// was shown, and when a game ended. A Share
// click counts by where Share was in the state before, and only when it was
// enabled there. While over, Share must be clickable too (blocked), and
// Shares and stand-ins count as something happening (activity).
import { extract, type State } from '@antithesishq/bombadil/browser';
import { customActionOf } from '../shared/actionOf.ts';
import { NO_CHECK, checkEvent, checkTransition, checkWords, type Check } from '../debugger/configProgress.ts';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { clickedBox, storage } from './crumbsClicks.ts';
import { endDifference, shareDifference, streakDifference, type SeenClipboard } from './endChecks.ts';
import { DAYS_KEY, FORGET_DAYS, PLACE_CLIPBOARD } from './endCustom.ts';
import { daysFrom, finishDay, streakOf, type Days } from './endDays.ts';
import { readEnd, seenClipboard, shareSpot, type ShareSpot } from './endPage.ts';
import { gameWords, gapBefore } from './endPlan.ts';
import { createRunReader, type RunModel } from './runReader.ts';
import { QUIET, shareTransition, type ShareEvent, type ShareWatch } from './shareWatch.ts';

export type EndModel = Omit<RunModel, 'waitFor'> & {
  /** The replies whose dated crumb is finished, as the spec's days have them. */
  finished: string[];
  share: ShareWatch;
  /** The stand-in in place for this arrival, or null: Share may only be clicked while there is one. */
  clipboard: SeenClipboard | null;
  /** Where to click Share, or null when it is not there. */
  shareAt: ClickTarget | null;
  endDifference: string | null;
  streakDifference: string | null;
  shareDifference: string | null;
  /** Changes with every move, Share click, stand-in and arrival; null while away. shareWorks is about it. */
  shareMove: string | null;
  waitFor: RunModel['waitFor'] | 'end' | 'streak' | 'share';
};

const MAX_WAIT_MS = 6000;

function readDays(win: Window): Days {
  return daysFrom(storage(win)?.getItem(DAYS_KEY) ?? null);
}

function createEndReader(): (state: State) => EndModel {
  let days: Days = {};
  /** The days as the page last read them: forgetDays changes nothing it shows until it is loaded again. */
  let known: Days = {};
  const read = createRunReader((reply) => days[reply] ?? null);
  let share: ShareWatch = QUIET;
  let shareMoves = 0;
  let arrival: string | null = null;
  let arrivalSince = 0;
  /** How this arrival came about, from its word: the crumb may be shown only some states later. */
  let way = 'unknown';
  let before: { share: ShareSpot | null; clipboard: SeenClipboard | null } = { share: null, clipboard: null };
  let checks: { end: Check; streak: Check; share: Check } = { end: NO_CHECK, streak: NO_CHECK, share: NO_CHECK };
  let blockedAt: number | null = null;

  /** The share events of this state, in order, with their words. */
  function shareEvents(state: State, run: RunModel, now: number, did: string[]): ShareEvent[] {
    const events: ShareEvent[] = [];
    if (run.arrival !== arrival) {
      arrival = run.arrival;
      arrivalSince = now;
      events.push({ type: 'arrived' });
    }
    const custom = customActionOf(state.lastAction);
    if (custom?.name === FORGET_DAYS) did.push('forgot');
    if (custom?.name === PLACE_CLIPBOARD) {
      did.push(`placed:${String(custom.args[0])}`);
      events.push({ type: 'placed' });
    }
    if (before.share !== null && clickedBox(state.lastAction, [before.share.box]) !== null) {
      const mode = before.clipboard?.mode ?? null;
      if (!before.share.enabled) did.push('deadShare');
      else if (mode === null) did.push('shareWithoutStandIn');
      else {
        did.push(`share:${mode}`, `turn:${share.status}>${mode}`);
        events.push({ type: 'shared', mode });
      }
    }
    return events;
  }

  return (state: State): EndModel => {
    const now = Date.now();
    const doc = state.document;
    const win = state.window;
    days = readDays(win);
    const run = read(state);
    const did = [...run.did];
    const { watch } = run;

    way = run.did.find((word) => word.startsWith('arrive:'))?.slice('arrive:'.length) ?? way;
    // The page reads the days when its crumb is shown, and again when a game ends.
    if (run.did.some((word) => word.startsWith('reply:'))) known = days;
    // A game that ended now is a day finished.
    if (watch.status === 'over' && run.did.includes('over')) {
      const { reply } = watch.board;
      days = finishDay(days, reply, { values: watch.board.values, tries: watch.tries });
      known = days;
      storage(win)?.setItem(DAYS_KEY, JSON.stringify(days));
      did.push(...gameWords(watch.tries), `finished:${reply}`, `streak:${streakOf(days, reply) ?? 'none'}`);
      if (gapBefore(Object.keys(days), reply)) did.push('gap');
    }
    if (watch.status === 'over' && run.did.some((word) => word.startsWith('reply:'))) {
      did.push(`backOver:${way}`);
      if (watch.tries.at(-1)?.kind === 'missed') did.push('backMissed');
    }

    const wasShare = share;
    for (const event of shareEvents(state, run, now, did)) {
      share = shareTransition(share, event);
      shareMoves += 1;
    }
    if (wasShare.status !== share.status && wasShare.status !== 'quiet' && share.status !== 'quiet') did.push(`note:${wasShare.status}>${share.status}`);

    const clipboard = run.arrival === null ? null : seenClipboard(win, arrivalSince);
    const spot = shareSpot(doc, win);
    before = { share: spot, clipboard };
    const seen = readEnd(doc, win, run.seen, clipboard);
    const differences = {
      endDifference: endDifference(watch, seen),
      streakDifference: streakDifference(watch, known, seen),
      shareDifference: shareDifference(watch, share, known, seen),
    };
    const shareMove = run.move && `${run.move}:${shareMoves}`;
    const was = checks;
    checks = {
      end: checkTransition(checks.end, checkEvent(run.move, differences.endDifference !== null, now)),
      streak: checkTransition(checks.streak, checkEvent(run.move, differences.streakDifference !== null, now)),
      share: checkTransition(checks.share, checkEvent(shareMove, differences.shareDifference !== null, now)),
    };
    did.push(...checkWords('end', was.end, checks.end), ...checkWords('streak', was.streak, checks.streak), ...checkWords('share', was.share, checks.share));

    const shareBlocked = watch.status === 'over' && run.path === '/crumbs' && spot?.clickable !== true;
    blockedAt = shareBlocked ? blockedAt ?? now : null;
    const waiting = (check: Check) => check.status === 'open' && now - check.since < MAX_WAIT_MS;
    const waitFor = run.waitFor ?? (waiting(checks.end) ? 'end'
      : waiting(checks.streak) ? 'streak'
        : waiting(checks.share) ? 'share'
          : blockedAt !== null && now - blockedAt < MAX_WAIT_MS ? 'controls'
            : null);
    return {
      ...run,
      ...differences,
      finished: Object.keys(days),
      share,
      clipboard,
      shareAt: spot?.target ?? null,
      shareMove,
      blocked: run.blocked || shareBlocked,
      activity: run.activity && `${run.activity}:${shareMoves}`,
      waitFor,
      did,
    };
  };
}

/** The run model, the end against it, and what the generator may do. */
export const endCell = extract(createEndReader());
