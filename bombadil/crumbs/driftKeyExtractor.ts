// Bombadil extractor for the keyboard-only `linked-list-index-drift` spec:
// drives DriftWatch and DriftFocusWatch from PressKey events via
// driftKeyEffectOf, verifying OperationBuilder, live readouts, monotonicity,
// linked-list SVG drawing, lower-wins ScoreCard & phone strip, keyboard focus
// and focus rings across all stops, and RunScroll on phone.
import { extract, type State } from '@antithesishq/bombadil/browser';
import { NO_CHECK, checkEvent, checkTransition, checkWords } from '../debugger/configProgress.ts';
import { isFadeStuck, watchFade, type FadeWatch } from '../visualiser/fadeChecks.ts';
import { answerNoteOf, cookieValue, REPLY_COOKIE } from './crumbReplies.ts';
import { crumbsTargets, CRUMBS_PATH } from './crumbsPage.ts';
import {
  driftDrawingDifference, driftEditorDifference, driftReadoutsDifference, driftScoreDifference,
} from './driftChecks.ts';
import { isControlBlocked, triesErrorOf } from './driftEvents.ts';
import {
  DRIFT_AWAY, driftFocusDifference, driftFocusTransition, driftTabAcrossEnd,
  isDriftFocusSeen, type DriftFocusEvent, type DriftFocusWatch, type DriftStop,
} from './driftFocusWatch.ts';
import { driftStopsNow, readDriftFocus, type DriftKeyModel } from './driftKeyPage.ts';
import {
  INITIAL_DRAFT_RESET, draftResetDifference, draftResetTransition, driftKeyEffectOf, driftSpeedEventOf,
  type DraftResetWatch,
} from './driftKeyPlan.ts';
import { readDriftPage, type SeenDriftPage } from './driftPage.ts';
import { DRIFT_GOAL, DRIFT_START, DRIFT_TARGET } from './driftPlan.ts';
import {
  AWAY_WATCH, driftWatchArrival, driftWatchExpectedList, driftWatchMove, driftWatchOps,
  driftWatchPhase, driftWatchSim, driftWatchSkipUnreachable, driftWatchStatus,
  driftWatchTransition, driftWatchTries, type DriftWatch,
} from './driftWatch.ts';
import { keyCodeOf } from './focusReader.ts';
import { KEYS } from './keyEvents.ts';
import { runnerDifference, type PageScroll } from './reach.ts';
import { pageScroll } from './reachPage.ts';
import { mayLoad } from './runEvents.ts';
import { NO_RUN, runScrollTransition, runToShow, type RunScroll } from './runScroll.ts';
import { SPEED_CLOSED, speedKeyDifference, speedKeyTransition, type SpeedKeys } from './speedKeys.ts';
import { STRIP_WIDTH } from './stripChecks.ts';
import type { StageFade } from './templateDrawChecks.ts';
import { NO_LIVE_READOUTS, monotonicReadoutTransition, type LiveReadoutWatch } from './templateReadoutChecks.ts';
import { readSpeedKeys } from './toolKeyPage.ts';

export type { DriftKeyModel };

const MAX_TRIES = 3;
const MAX_WAIT_MS = 4000;
const FOCUS_WAIT_MS = 2000;

function createDriftKeyReader(): (state: State) => DriftKeyModel {
  let watch: DriftWatch = AWAY_WATCH;
  let focus: DriftFocusWatch = DRIFT_AWAY;
  let speedKeys: SpeedKeys = SPEED_CLOSED;
  let draftReset: DraftResetWatch = INITIAL_DRAFT_RESET;
  let stops: DriftStop[] = [];
  let started = false;
  let arrivals = 0;
  let arrivedAt = 0;
  let focusMoves = 0;
  let speedMoves = 0;
  let triesLeftBefore: number | null = null;
  let fadeWatch: FadeWatch = { status: 'still' };
  let liveWatch: LiveReadoutWatch = NO_LIVE_READOUTS;
  let runScrollState: RunScroll = NO_RUN;
  let runScrollSince: number | null = null;
  let checks = { editor: NO_CHECK, readout: NO_CHECK, draw: NO_CHECK, score: NO_CHECK, focus: NO_CHECK, speed: NO_CHECK };
  let prevSeen: SeenDriftPage | null = null;
  let prevScroll: PageScroll = { y: 0, max: 0, height: 800 };

  return (state: State): DriftKeyModel => {
    const now = Date.now();
    const { document: doc, window: win, lastAction: lastAct } = state;
    const path = win.location.pathname;
    const scroll = pageScroll(win);
    const phone = win.innerWidth <= STRIP_WIDTH;
    const targets = crumbsTargets(doc, win);
    const did: string[] = [];

    const note = answerNoteOf(doc.cookie);
    const driftRequested = path === CRUMBS_PATH && cookieValue(doc.cookie, REPLY_COOKIE) === 'index-drift';
    const seen = readDriftPage(doc, win);
    const seenFocus = readDriftFocus(doc, win);
    const seenSpeed = path === CRUMBS_PATH ? readSpeedKeys(doc, win) : null;
    const freshReply = note !== null && note.receivedAt >= win.performance.timeOrigin;
    const onDrift = path === CRUMBS_PATH && seen !== null && freshReply && note.name === 'index-drift';
    const docKey = path === CRUMBS_PATH ? String(Math.round(win.performance.timeOrigin)) : null;
    const curArrival = driftWatchArrival(watch);
    let arrivedNow = false;

    const moveFocus = (next: DriftFocusWatch): void => {
      if (next !== focus) focusMoves += 1;
      focus = next;
    };
    const stepFocus = (event: DriftFocusEvent): void => moveFocus(driftFocusTransition(focus, event));
    const resetPage = (): void => {
      speedKeys = speedKeyTransition(speedKeys, { type: 'arrived' });
      draftReset = draftResetTransition(draftReset, { type: 'reset' });
      stops = [];
      fadeWatch = { status: 'still' };
      liveWatch = monotonicReadoutTransition(liveWatch, { type: 'reset' }).state;
      runScrollState = NO_RUN;
      runScrollSince = null;
      triesLeftBefore = null;
    };

    if (docKey === null) {
      watch = driftWatchTransition(watch, { type: 'left' });
      stepFocus({ type: 'left' });
      resetPage();
    } else if (curArrival === null || !curArrival.startsWith(`${docKey}:`)) {
      arrivals += 1;
      arrivedNow = true;
      watch = driftWatchTransition(watch, { type: 'arrived', arrival: `${docKey}:${arrivals}` });
      stepFocus({ type: 'arrived' });
      resetPage();
      focusMoves += 1;
      speedMoves += 1;
      arrivedAt = now;
    }
    const thrownOff = path !== CRUMBS_PATH
      ? `left /crumbs to ${path}`
      : (!started || arrivedNow) && !mayLoad(lastAct) ? 'the page loaded again though nobody asked' : null;
    started = true;
    const arrival = driftWatchArrival(watch);
    if (onDrift && watch.status === 'loading') watch = driftWatchTransition(watch, { type: 'shown' });

    if (keyCodeOf(lastAct) === KEYS.tab) {
      runScrollState = runScrollTransition(runScrollState, { type: 'wheeled' });
      runScrollSince = null;
    }

    let editorDifference: string | null = null;
    let readoutDifference: string | null = null;
    let readoutRegressed: string | null = null;
    let drawingDifference: string | null = null;
    let scoreDifference: string | null = null;
    let triesWrong: string | null = null;
    let runnerDiff: string | null = null;
    let drawSettling = false;

    if (onDrift && seen !== null) {
      const wasActive = watch.status === 'running' || watch.status === 'scoring';
      const code = keyCodeOf(lastAct);
      const speedWas = speedKeys;
      const speedEvent = arrivedNow || code === null ? null : driftSpeedEventOf(code, focus, speedKeys);
      if (speedEvent !== null) {
        speedKeys = speedKeyTransition(speedKeys, speedEvent);
        if (speedKeys !== speedWas) speedMoves += 1;
        did.push(`speed:${speedEvent.type}`);
      }
      const effect = arrivedNow || code === null || (speedWas.status === 'open' && code !== KEYS.tab)
        ? null
        : driftKeyEffectOf(code, watch, focus, stops, prevSeen?.editor ?? null);
      if (effect !== null) {
        did.push(...effect.words);
        if (effect.drift !== null) {
          watch = driftWatchTransition(watch, effect.drift);
          if (effect.drift.type === 'add') draftReset = draftResetTransition(draftReset, { type: 'added' });
        }
      }

      if (watch.status === 'running' && effect?.drift?.type !== 'run') {
        watch = driftWatchTransition(watch, { type: 'observeRunning', skipReachable: seen.spots.skip !== null });
      }
      if (watch.status === 'running' || watch.status === 'scoring') {
        if (seen.triesLeft === String(MAX_TRIES - (watch.tries.length + 1))) {
          watch = driftWatchTransition(watch, { type: 'scored' });
        } else if (watch.status === 'running' && effect?.drift?.type !== 'run' && seen.toolbar?.label === 'Replay') {
          watch = driftWatchTransition(watch, { type: 'animationDone' });
        }
      }

      const nowStatus = driftWatchStatus(watch);
      const endedBySelf =
        wasActive &&
        (nowStatus === 'ready' || nowStatus === 'over') &&
        effect?.drift?.type !== 'skip';
      const nextStops = driftStopsNow(watch, seen, stops);
      if (!arrivedNow && effect?.focus !== null && effect !== null) {
        if (effect.focus.type === 'tabbed' && endedBySelf) {
          moveFocus(driftTabAcrossEnd(focus, effect.focus.stops, nextStops, seenFocus));
        } else {
          stepFocus(effect.focus);
        }
      }
      stops = nextStops;
      if (stops.length > 0) stepFocus({ type: 'stops', stops });
      stepFocus({ type: 'seen', stop: seenFocus.stop === 'other' ? null : seenFocus.stop });

      const ops = driftWatchOps(watch);
      const status = driftWatchStatus(watch);
      const phase = driftWatchPhase(watch);
      const sim = driftWatchSim(watch);
      fadeWatch = watchFade(fadeWatch, seen.fade, now);
      const fade: StageFade = isFadeStuck(fadeWatch, now) ? 'stuck' : fadeWatch.status === 'fading' ? 'fading' : 'still';
      drawSettling = phase !== 'running' && fade === 'fading';

      const draftResetDiff = draftResetDifference(draftReset, seen.editor);
      draftReset = draftResetTransition(draftReset, {
        type: 'seen',
        valueInput: seen.editor.valueInput,
        indexInput: seen.editor.indexInput,
      });
      editorDifference = driftEditorDifference(DRIFT_START, DRIFT_TARGET, ops, seen.editor, status) ?? draftResetDiff;
      readoutDifference = driftReadoutsDifference(seen.readouts, phase, sim);
      const liveNums = seen.readouts.filter((r) => /^\d+$/.test(r.value)).map((r) => Number(r.value));
      const runKey = watch.status === 'running' || watch.status === 'scoring' ? watch.runId : `${arrival ?? 'away'}:idle`;
      const mono = monotonicReadoutTransition(liveWatch, {
        type: 'sample', runKey,
        playingForward: watch.status === 'running' && seen.toolbar?.label === 'Pause' && lastAct === 'Wait',
        values: liveNums,
      });
      liveWatch = mono.state;
      readoutRegressed = mono.regressed;

      drawingDifference = driftDrawingDifference(seen.list, fade, phase, driftWatchExpectedList(watch, DRIFT_START));
      scoreDifference = driftScoreDifference(DRIFT_GOAL, {
        status, tries: driftWatchTries(watch), liveCost: seen.readouts[0]?.value ?? '',
        chips: seen.chips, triesLeft: seen.triesLeft, scoreLabel: seen.scoreLabel,
        badge: seen.badge, miss: seen.miss, messages: seen.messages,
        sharePresent: seen.sharePresent, strip: seen.strip, viewportWidth: win.innerWidth,
      });
      const tErr = triesErrorOf(seen.chips, seen.triesLeft, triesLeftBefore);
      triesWrong = tErr.error;
      triesLeftBefore = tErr.nextLeft;

      if (phone) {
        runScrollState = runScrollTransition(runScrollState, {
          type: 'running', run: watch.status === 'running' ? watch.runId : null, from: prevScroll.y,
        });
        if (runToShow(runScrollState) !== null) {
          runnerDiff = runnerDifference(seen.runner, scroll);
          const resting = Math.abs(scroll.y - prevScroll.y) <= 0.5;
          runScrollState = runScrollTransition(runScrollState, { type: 'seen', y: scroll.y, shown: runnerDiff === null && resting });
        }
        runScrollSince = runToShow(runScrollState) !== null && runnerDiff !== null ? runScrollSince ?? now : null;
      }
    }

    const move = driftWatchMove(watch);
    const focusMove = arrival && `${arrival}:${focusMoves}`;
    const speedMove = arrival && `${arrival}:${speedMoves}`;
    const pendingSkipHandoff = watch.status === 'scoring' && focus.status === 'on' && focus.stop === 'skip' && seenFocus.stop === null;
    const focusDifference = !onDrift || speedKeys.status === 'open' || pendingSkipHandoff ? null : driftFocusDifference(focus, seenFocus);
    const speedDifference = onDrift ? speedKeyDifference(speedKeys, seenSpeed) : null;
    const was = checks;
    checks = {
      editor: checkTransition(checks.editor, checkEvent(move, editorDifference !== null, now)),
      readout: checkTransition(checks.readout, checkEvent(move, readoutDifference !== null, now)),
      draw: checkTransition(checks.draw, checkEvent(move, drawingDifference !== null, now)),
      score: checkTransition(checks.score, checkEvent(move, scoreDifference !== null, now)),
      focus: checkTransition(checks.focus, checkEvent(focusMove, focusDifference !== null, now)),
      speed: checkTransition(checks.speed, checkEvent(speedMove, speedDifference !== null, now)),
    };
    did.push(
      ...checkWords('editor', was.editor, checks.editor),
      ...checkWords('readout', was.readout, checks.readout),
      ...checkWords('draw', was.draw, checks.draw),
      ...checkWords('score', was.score, checks.score),
      ...checkWords('focus', was.focus, checks.focus),
      ...checkWords('speed', was.speed, checks.speed),
    );
    prevSeen = seen;
    prevScroll = scroll;

    const loading = path === CRUMBS_PATH && (!freshReply || (driftRequested ? !onDrift : note.name === 'index-drift' && seen === null));
    const openCheck =
      [checks.editor, checks.readout, checks.draw, checks.score].some((c) => c.status === 'open' && now - c.since < MAX_WAIT_MS) ||
      (checks.focus.status === 'open' && now - checks.focus.since < FOCUS_WAIT_MS) ||
      (checks.speed.status === 'open' && now - checks.speed.since < FOCUS_WAIT_MS);
    const scrolling = runScrollSince !== null && now - runScrollSince < FOCUS_WAIT_MS;
    const waitFor = loading && now - arrivedAt < MAX_WAIT_MS ? 'crumb' : scrolling ? 'scroll' : drawSettling || openCheck ? 'check' : null;
    const focusSeen = onDrift && (speedKeys.status === 'open'
      ? focus.status === 'on' && focus.stop === 'speed' && seenSpeed?.open === true && seenSpeed.lit === speedKeys.lit
      : isDriftFocusSeen(focus, seenFocus.stop));

    return {
      path, arrival, driftRequested, loading, status: driftWatchStatus(watch), triesCount: driftWatchTries(watch).length,
      seen, move,
      activity: watch.status === 'running' || watch.status === 'scoring'
        ? null
        : `${path}:${move ?? 'away'}:${focusMoves}:${speedMoves}:${seen?.editor.valueInput ?? ''}:${seen?.editor.indexInput ?? ''}:${seen?.editor.kind ?? ''}`,
      progress: watch.status === 'running' && seen !== null ? `${watch.runId}:${seen.toolbar?.caption ?? ''}` : null,
      activeRun: watch.status === 'running' || watch.status === 'scoring' ? watch.runId : null,
      skipPending: watch.status === 'running' && watch.skipped ? watch.runId : null,
      scoringRun: watch.status === 'scoring' ? watch.runId : null,
      skipUnreachable: driftWatchSkipUnreachable(watch),
      editorDifference, readoutDifference, readoutRegressed, drawingDifference, scoreDifference, triesWrong,
      focus, stops, focusSeen, speedKeys, speedMove, speedDifference, focusMove, focusDifference,
      thrownOff,
      alerts: path === CRUMBS_PATH && seen ? seen.alerts : [],
      blocked: onDrift && seen !== null && ((targets.goBack === null && targets.home === null) || isControlBlocked(watch, seen)),
      phone, scroll, runScroll: phone ? runToShow(runScrollState) : null, runnerDifference: runnerDiff, targets, waitFor, did,
    };
  };
}

export const driftKeyCell = extract(createDriftKeyReader());
