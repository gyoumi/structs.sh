// Bombadil extractor for `linked-list-index-drift` (3c.1): tracks arrival,
// tries (lower-wins), OperationBuilder editor checks, Cost === Operations +
// Nodes walked readouts, forward monotonicity, linked-list SVG markers/geometry
// with bounded fade deadline, ScoreCard + phone strip, and phone scroll/runner
// visibility.
import { extract, type State } from '@antithesishq/bombadil/browser';
import { NO_CHECK, checkEvent, checkTransition, checkWords, type Check } from '../debugger/configProgress.ts';
import { isFadeStuck, watchFade, type FadeWatch } from '../visualiser/fadeChecks.ts';
import { answerNoteOf } from './crumbReplies.ts';
import type { Tried } from './crumbScores.ts';
import { crumbsTargets, CRUMBS_PATH, HOME_PATH, type CrumbsTargets } from './crumbsPage.ts';
import {
  driftDrawingDifference,
  driftEditorDifference,
  driftReadoutsDifference,
  driftScoreDifference,
  parseOpText,
  simulateDrift,
  type DriftGameStatus,
  type DriftSim,
  type ListOp,
} from './driftChecks.ts';
import { readDriftPage, type SeenDriftPage } from './driftPage.ts';
import { DRIFT_GOAL, DRIFT_START, DRIFT_TARGET } from './driftPlan.ts';
import { runnerDifference, type PageScroll } from './reach.ts';
import { gutterPoint, pageScroll } from './reachPage.ts';
import { STILL, scrollTransition, type ScrollWatch } from './scrollWatch.ts';
import { STRIP_WIDTH } from './stripChecks.ts';
import type { DrawPhase, StageFade } from './templateDrawChecks.ts';
import { NO_LIVE_READOUTS, monotonicReadoutTransition, type LiveReadoutWatch } from './templateReadoutChecks.ts';

export type DriftModel = {
  path: string;
  arrival: string | null;
  loading: boolean;
  status: DriftGameStatus;
  triesCount: number;
  seen: SeenDriftPage | null;
  focused: 'value' | 'index' | 'other';
  move: string | null;
  activity: string | null;
  editorDifference: string | null;
  readoutDifference: string | null;
  readoutRegressed: string | null;
  drawingDifference: string | null;
  scoreDifference: string | null;
  triesWrong: string | null;
  thrownOff: string | null;
  alerts: string[];
  blocked: boolean;
  phone: boolean;
  scroll: PageScroll;
  wheelFrom: { x: number; y: number };
  scrollAsk: string | null;
  scrollStuck: boolean;
  runScroll: string | null;
  runnerDifference: string | null;
  targets: CrumbsTargets;
  waitFor: 'crumb' | 'check' | 'scroll' | null;
  did: string[];
};

const MAX_WAIT_MS = 4000;
const RUN_SCROLL_WAIT_MS = 2000;

function focusedOf(doc: Document): 'value' | 'index' | 'other' {
  const el = doc.activeElement;
  if (!(el instanceof HTMLInputElement)) return 'other';
  const label = el.getAttribute('aria-label');
  return label === 'Value' ? 'value' : label === 'Index' ? 'index' : 'other';
}

function createDriftReader(): (state: State) => DriftModel {
  let arrival: string | null = null;
  let arrivals = 0;
  let moves = 0;
  let runs = 0;
  let arrivedAt = 0;
  let status: DriftGameStatus = 'ready';
  let tries: Tried[] = [];
  let runningSim: DriftSim | null = null;
  let lastSim: DriftSim | null = null;
  let sawSkipEnabled = false;
  let triesLeftBefore: number | null = null;
  let fadeWatch: FadeWatch = { status: 'still' };
  let liveWatch: LiveReadoutWatch = NO_LIVE_READOUTS;
  let scrollWatch: ScrollWatch = STILL;
  let scrollAsk: string | null = null;
  let scrollAskSince = 0;
  let scrollCount = 0;
  let runScroll: string | null = null;
  let runScrollSince: number | null = null;
  let checks = { editor: NO_CHECK, readout: NO_CHECK, draw: NO_CHECK, score: NO_CHECK };
  let prevSeen: SeenDriftPage | null = null;
  let prevScroll: PageScroll = { y: 0, max: 0, height: 800 };

  return (state: State): DriftModel => {
    const now = Date.now();
    const { document: doc, window: win } = state;
    const path = win.location.pathname;
    const scroll = pageScroll(win);
    const phone = win.innerWidth <= STRIP_WIDTH;
    const targets = crumbsTargets(doc, win);
    const did: string[] = [];

    const note = answerNoteOf(doc.cookie);
    const seen = readDriftPage(doc, win);
    const freshReply = note !== null && note.receivedAt >= win.performance.timeOrigin;
    const onDrift = path === CRUMBS_PATH && seen !== null && freshReply && note.name === 'index-drift';
    const docKey = path === CRUMBS_PATH ? String(Math.round(win.performance.timeOrigin)) : null;

    if (docKey === null) {
      arrival = null;
      status = 'ready';
      tries = [];
      runningSim = null;
      lastSim = null;
      fadeWatch = { status: 'still' };
      liveWatch = monotonicReadoutTransition(liveWatch, { type: 'reset' }).state;
    } else if (arrival === null || !arrival.startsWith(`${docKey}:`)) {
      arrivals += 1;
      arrival = `${docKey}:${arrivals}`;
      arrivedAt = now;
      moves = 0;
      status = 'ready';
      tries = [];
      runningSim = null;
      lastSim = null;
      sawSkipEnabled = false;
      triesLeftBefore = null;
      fadeWatch = { status: 'still' };
      liveWatch = monotonicReadoutTransition(liveWatch, { type: 'reset' }).state;
      scrollWatch = scrollTransition(STILL, { type: 'arrived', y: scroll.y });
      runScroll = null;
      runScrollSince = null;
    }

    const lastAct = state.lastAction;
    if (lastAct !== null && typeof lastAct === 'object' && ('ScrollDown' in lastAct || 'ScrollUp' in lastAct)) {
      const way = 'ScrollDown' in lastAct ? 'down' : 'up';
      const room = way === 'down' ? prevScroll.max - prevScroll.y > 0.5 : prevScroll.y > 0.5;
      scrollCount += 1;
      scrollAsk = arrival && `${arrival}:${scrollCount}`;
      scrollAskSince = now;
      scrollWatch = scrollTransition(scrollWatch, { type: 'wheeled', way, room });
      runScroll = null;
      runScrollSince = null;
    }
    scrollWatch = scrollTransition(scrollWatch, { type: 'seen', y: scroll.y, now });
    prevScroll = scroll;

    let editorDifference: string | null = null;
    let readoutDifference: string | null = null;
    let readoutRegressed: string | null = null;
    let drawingDifference: string | null = null;
    let scoreDifference: string | null = null;
    let triesWrong: string | null = null;
    let runnerDiff: string | null = null;
    let drawSettling = false;

    if (onDrift && seen !== null) {
      const toolbarComplete = seen.toolbar?.label === 'Replay';
      const toolbarPlaying = seen.toolbar?.label === 'Pause';
      // Detect Run transition from DOM state (skip button becomes enabled).
      if (status === 'ready' && !seen.editor.skipDisabled) {
        const ops = seen.editor.items.map((it) => parseOpText(it.text)).filter((o): o is ListOp => o !== null);
        runningSim = simulateDrift(DRIFT_START, DRIFT_TARGET, DRIFT_GOAL, ops);
        status = 'running';
        sawSkipEnabled = true;
        runs += 1;
        moves += 1;
        if (phone) {
          runScroll = `${arrival}:${runs}`;
          runScrollSince = now;
        }
        did.push('drift:run');
      } else if (status === 'running') {
        if (!seen.editor.skipDisabled) sawSkipEnabled = true;
        if (sawSkipEnabled && seen.editor.skipDisabled && toolbarComplete && runningSim !== null) {
          tries = [...tries, runningSim.tried];
          lastSim = runningSim;
          runningSim = null;
          sawSkipEnabled = false;
          status = tries.length >= 3 ? 'over' : 'ready';
          moves += 1;
          did.push(lastSim.tried.kind === 'missed' ? 'drift:missed' : lastSim.tried.goal ? 'drift:solvedGoal' : 'drift:solvedCostly');
          if (status === 'over') did.push('drift:over');
        }
      } else if (prevSeen !== null) {
        if (seen.editor.items.length !== prevSeen.editor.items.length || seen.editor.hint !== prevSeen.editor.hint) {
          moves += 1;
        }
        if (seen.editor.items.length === 0 && prevSeen.editor.items.length > 0) did.push('drift:cleared');
        if (seen.editor.items.length < prevSeen.editor.items.length && seen.editor.items.length > 0) did.push('drift:removed');
        if (seen.editor.items.some((i) => i.invalid)) did.push('drift:invalidQueue');
        if (seen.editor.hint.includes('Delete takes an index')) did.push('drift:invalidDraft');
        if (seen.editor.hint.includes('empty, so there is nothing to delete')) did.push('drift:emptyDelete');
      }

      const phase: DrawPhase =
        status === 'running' ? 'running' : toolbarComplete && lastSim !== null ? 'complete' : 'before';
      fadeWatch = watchFade(fadeWatch, seen.fade, now);
      const fade: StageFade = isFadeStuck(fadeWatch, now) ? 'stuck' : fadeWatch.status === 'fading' ? 'fading' : 'still';
      drawSettling = phase !== 'running' && fade === 'fading';

      editorDifference = driftEditorDifference(DRIFT_START, DRIFT_TARGET, seen.editor, status);
      const sim = status === 'running' ? runningSim : phase === 'complete' ? lastSim : null;
      readoutDifference = driftReadoutsDifference(seen.readouts, phase, sim);
      const liveNums = seen.readouts.filter((r) => /^\d+$/.test(r.value)).map((r) => Number(r.value));
      const playingForward = status === 'running' && toolbarPlaying && lastAct === 'Wait';
      const mono = monotonicReadoutTransition(liveWatch, { type: 'sample', runKey: `${arrival}:${runs}`, playingForward, values: liveNums });
      liveWatch = mono.state;
      readoutRegressed = mono.regressed;

      const expectedList = phase === 'complete' && lastSim !== null ? lastSim.finalList : DRIFT_START;
      drawingDifference = driftDrawingDifference(seen.list, fade, phase, expectedList);
      scoreDifference = driftScoreDifference(DRIFT_GOAL, {
        status,
        tries,
        liveCost: seen.readouts[0]?.value ?? '',
        chips: seen.chips,
        triesLeft: seen.triesLeft,
        scoreLabel: seen.scoreLabel,
        badge: seen.badge,
        miss: seen.miss,
        messages: seen.messages,
        sharePresent: seen.sharePresent,
        strip: seen.strip,
        viewportWidth: win.innerWidth,
      });

      const held = seen.chips.filter((c) => c !== '–').length;
      if (held > 3) triesWrong = `${held} chips hold a try`;
      else if (!/^[0-3]$/.test(seen.triesLeft)) triesWrong = `Tries left is ${JSON.stringify(seen.triesLeft)}`;
      else {
        const left = Number(seen.triesLeft);
        if (triesLeftBefore !== null && left > triesLeftBefore) triesWrong = `Tries left went up from ${triesLeftBefore} to ${left}`;
        triesLeftBefore = left;
      }

      if (phone && runScroll !== null) {
        runnerDiff = runnerDifference(seen.runner, scroll);
        if (runnerDiff === null) runScrollSince = null;
      }
    }

    const move = arrival && `${arrival}:${moves}`;
    const was = checks;
    checks = {
      editor: checkTransition(checks.editor, checkEvent(move, editorDifference !== null, now)),
      readout: checkTransition(checks.readout, checkEvent(move, readoutDifference !== null, now)),
      draw: checkTransition(checks.draw, checkEvent(move, drawingDifference !== null, now)),
      score: checkTransition(checks.score, checkEvent(move, scoreDifference !== null, now)),
    };
    did.push(...checkWords('editor', was.editor, checks.editor), ...checkWords('readout', was.readout, checks.readout), ...checkWords('draw', was.draw, checks.draw), ...checkWords('score', was.score, checks.score));
    prevSeen = seen;

    const loading = path === CRUMBS_PATH && (!freshReply || (note.name === 'index-drift' && seen === null));
    const openAny = Object.values(checks).some((c) => c.status === 'open' && now - c.since < MAX_WAIT_MS);
    const scrolling = (scrollWatch.status !== 'still' && now - scrollAskSince < RUN_SCROLL_WAIT_MS) || (runScrollSince !== null && now - runScrollSince < RUN_SCROLL_WAIT_MS);
    const waitFor = loading && now - arrivedAt < MAX_WAIT_MS ? 'crumb' : scrolling ? 'scroll' : drawSettling || openAny ? 'check' : null;
    const blocked = onDrift && seen !== null && (targets.goBack === null && targets.home === null);
    const thrownOff = path !== CRUMBS_PATH && path !== HOME_PATH ? `left /crumbs to ${path}` : null;

    return {
      path,
      arrival,
      loading,
      status,
      triesCount: tries.length,
      seen,
      focused: focusedOf(doc),
      move,
      activity: status === 'running' ? null : `${path}:${move ?? 'away'}:${seen?.editor.valueInput ?? ''}:${seen?.editor.indexInput ?? ''}:${seen?.editor.kind ?? ''}`,
      editorDifference,
      readoutDifference,
      readoutRegressed,
      drawingDifference,
      scoreDifference,
      triesWrong,
      thrownOff,
      alerts: path === CRUMBS_PATH && seen ? seen.alerts : [],
      blocked,
      phone,
      scroll,
      wheelFrom: gutterPoint(doc, win),
      scrollAsk,
      scrollStuck: scrollWatch.status === 'asked',
      runScroll,
      runnerDifference: runnerDiff,
      targets,
      waitFor,
      did,
    };
  };
}

export const driftCell = extract(createDriftReader());
