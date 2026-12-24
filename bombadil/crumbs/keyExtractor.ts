// Bombadil extraction for the keys spec (3a.7a): the run reader
// (runReader.ts) with the keys' events, in one cell with the focus watch
// (focusWatch.ts) and the help. Each state a key pressed acts on the run
// watch, the focus and the stops of the state before (keyEvents.ts); a mouse
// click on a slot, Run, Skip or the Speed menu focuses it by where it landed
// in the state before (Run then sends it to Skip). Then the stops of the
// state now are given to the focus watch, which is compared with the page
// (keyPage.ts): within 1s of each focus move the focused stop must be the one
// it says, with its ring when a key brought it there; while the Speed list is
// open it is not checked. A Tab in the state a run ended by itself may have
// come before, during or after the end (tabAcrossEnd). How many drawings are
// stops follows from the crumb, not the page, so a drawing no key can reach
// fails. The help is open or closed as the keys left it (closed on each
// arrival), with its text when open. The trace's words: those of 3a.3, each
// key's (keyEvents.ts), `pick:mouse` and `run:mouse`, and `skipGone` when the
// focused Skip went away as a run ended by itself.
import { extract, type Action, type State } from '@antithesishq/bombadil/browser';
import { NO_CHECK, checkEvent, checkTransition, checkWords, type Check } from '../debugger/configProgress.ts';
import { clickedBox } from './crumbsClicks.ts';
import { CRUMBS_PATH } from './crumbsPage.ts';
import { AWAY, focusDifference, focusTransition, isFocusSeen, stopsOf, tabAcrossEnd, type FocusEvent, type FocusWatch, type Stop } from './focusWatch.ts';
import { keyEffectOf, type KeyEffect } from './keyEvents.ts';
import { HELP_TEXT, NO_BOXES, readKeys, type KeyBoxes, type SeenHelp } from './keyPage.ts';
import { createRunReader, type RunModel } from './runReader.ts';
import type { RunEvent, RunWatch } from './runWatch.ts';
import { drawingsBefore } from './swapChecks.ts';
import { lockedSlots } from './swapWatch.ts';

export type KeyModel = Omit<RunModel, 'waitFor'> & {
  focus: FocusWatch;
  /** The page's focus against the watch; null while away or while the Speed list is open. */
  focusDifference: string | null;
  /** Whether the page has the focus on the watch's stop, so a key pressed now lands there. */
  focusSeen: boolean;
  /** Changes with each focus event that changed the watch, and each arrival; null while away. focusMatches is about it. */
  focusMove: string | null;
  /** Whether the keys left the help open. */
  helpOpen: boolean;
  helpDifference: string | null;
  /** Changes with each key on the help, and each arrival; null while away. helpMatches is about it. */
  helpMove: string | null;
  /** The Tab stops of the page now, in order; none while no game is shown. */
  stops: Stop[];
  /** The generator only waits: for what the run reader waits for, or for the focus or the help to match. */
  waitFor: RunModel['waitFor'] | 'focus' | 'help';
};

/** The generator waits for the focus or the help at most this long: 1s over their properties. */
const MATCH_WAIT_MS = 2000;

/** The code of the key pressed in this state, or null when it was no key. */
const keyCodeOf = (action: Action | null): number | null =>
  action !== null && typeof action === 'object' && 'PressKey' in action ? action.PressKey.code : null;

/** The stops the run watch gives; none while no game is shown. */
function stopsNow(watch: RunWatch): Stop[] {
  if (watch.status === 'away' || watch.status === 'loading') return [];
  const { reply, values } = watch.board;
  const locked = lockedSlots(reply);
  const free = values.map((_, i) => i).filter((i) => !locked.includes(i));
  const loaded = watch.status !== 'ready' || watch.stages === 'after';
  return stopsOf({ game: watch.status, free, drawings: drawingsBefore(reply, values).length, loaded });
}

/** How the help differs from what the keys left, in words; null when it matches. */
function helpDifference(open: boolean, seen: SeenHelp): string | null {
  if (seen === null) return 'The "Keyboard controls" help is missing';
  if (seen.open !== open) return `The help should be ${open ? 'open' : 'closed'}, but it is ${seen.open ? 'open' : 'closed'}`;
  return open && seen.text !== HELP_TEXT ? `The open help says ${JSON.stringify(seen.text)}` : null;
}

/** The focus events of a mouse click of this state, by where it landed among the controls of the state before. */
function clickFocus(action: Action | null, boxes: KeyBoxes, did: readonly string[]): FocusEvent[] {
  if (clickedBox(action, [boxes.fastest, boxes.speed].flatMap((box) => (box ? [box] : []))) !== null) return [{ type: 'clicked', stop: 'speed' }];
  const slot = clickedBox(action, boxes.slots);
  if (slot !== null) return did.some((word) => word === 'pick' || word === 'unpick' || word === 'swap') ? [{ type: 'clicked', stop: `slot:${slot}` }] : [];
  if (boxes.run !== null && clickedBox(action, [boxes.run]) !== null && did.includes('run')) {
    return [{ type: 'clicked', stop: 'run' }, { type: 'sent', stop: 'skip', byKey: false }];
  }
  return boxes.skip !== null && clickedBox(action, [boxes.skip]) !== null && did.includes('skip') ? [{ type: 'clicked', stop: 'skip' }] : [];
}

function createKeyReader(): (state: State) => KeyModel {
  let pending: RunEvent[] = [];
  const readRun = createRunReader(() => null, null, { events: () => pending });
  let watch: RunWatch = { status: 'away' };
  let focus: FocusWatch = AWAY;
  let stops: Stop[] = [];
  let boxes: KeyBoxes = NO_BOXES;
  let arrival: string | null = null;
  let helpOpen = false;
  let counts = { focus: 0, help: 0 };
  let checks: { focus: Check; help: Check } = { focus: NO_CHECK, help: NO_CHECK };

  return (state: State): KeyModel => {
    const now = Date.now();
    const code = keyCodeOf(state.lastAction);
    const effect: KeyEffect | null = code === null ? null : keyEffectOf(code, watch, focus, stops);
    pending = effect?.run ? [effect.run] : [];
    const run = readRun(state);
    pending = [];
    const seen = run.path === CRUMBS_PATH ? readKeys(state.document, state.window) : null;
    const did = [...run.did];
    const focusBefore = focus;
    const moveTo = (next: FocusWatch): void => {
      if (next !== focus) counts = { ...counts, focus: counts.focus + 1 };
      focus = next;
    };
    const step = (event: FocusEvent): void => moveTo(focusTransition(focus, event));
    watch = run.watch;
    stops = stopsNow(watch);

    if (run.arrival === null) step({ type: 'left' });
    else if (run.arrival !== arrival) {
      step({ type: 'arrived' });
      helpOpen = false;
      counts = { focus: counts.focus + 1, help: counts.help + 1 };
    } else if (effect !== null) {
      did.push(...effect.words);
      if (effect.focus?.type === 'tabbed' && seen !== null && run.did.includes('endedBySelf')) moveTo(tabAcrossEnd(focus, effect.focus.stops, stops, seen.focus));
      else if (effect.focus !== null) step(effect.focus);
      if (effect.help) {
        helpOpen = !helpOpen;
        counts = { ...counts, help: counts.help + 1 };
      }
    } else {
      const events = clickFocus(state.lastAction, boxes, run.did);
      events.forEach(step);
      if (events.length > 0 && run.did.includes('pick')) did.push('pick:mouse');
      if (events.length > 0 && run.did.includes('run')) did.push('run:mouse');
    }
    arrival = run.arrival;
    if (stops.length > 0) {
      step({ type: 'stops', stops });
      if (focus.status === 'nowhere' && focus.from === 'skip' && focus !== focusBefore && did.includes('endedBySelf')) did.push('skipGone');
    }
    const seenStop = seen?.focus.stop ?? null;
    step({ type: 'seen', stop: seenStop === 'other' ? null : seenStop });
    boxes = seen?.boxes ?? NO_BOXES;

    const inGame = watch.status !== 'away' && watch.status !== 'loading';
    const focusMove = arrival && `${arrival}:${counts.focus}`;
    const helpMove = arrival && `${arrival}:${counts.help}`;
    const focusWrong = seen === null || seen.speedOpen ? null : focusDifference(focus, seen.focus);
    const helpWrong = seen === null || !inGame ? null : helpDifference(helpOpen, seen.help);
    const was = checks;
    checks = {
      focus: checkTransition(checks.focus, checkEvent(focusMove, focusWrong !== null, now)),
      help: checkTransition(checks.help, checkEvent(helpMove, helpWrong !== null, now)),
    };
    did.push(...checkWords('focus', was.focus, checks.focus), ...checkWords('help', was.help, checks.help));
    const waiting = (check: Check) => check.status === 'open' && now - check.since < MATCH_WAIT_MS;
    const waitFor = run.waitFor ?? (waiting(checks.focus) ? 'focus' : waiting(checks.help) ? 'help' : null);
    return {
      ...run,
      // A Tab or the help is something going on too.
      activity: run.activity === null ? null : `${run.activity}:${counts.focus}:${counts.help}`,
      focus,
      focusDifference: focusWrong,
      focusSeen: seen !== null && isFocusSeen(focus, seen.focus.stop),
      focusMove,
      helpOpen,
      helpDifference: helpWrong,
      helpMove,
      stops,
      waitFor,
      did,
    };
  };
}

/** The run watch, the focus and the help against the page, and what the generator may do. */
export const keyCell = extract(createKeyReader());
