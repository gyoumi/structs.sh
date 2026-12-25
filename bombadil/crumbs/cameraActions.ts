// Guided Bombadil actions for the drawing keys spec (3a.7c): keys only, no
// Click and no MouseDrag. Like keyActions.ts it asks for the array crumbs,
// one-stage and two-stage ones in turn, unseen templates first, started over,
// and plays the three tries one segment at a time (cameraPlan.ts): before a
// Run it visits a drawing (on two stages often both) with zoom, pan and fit
// keys and keys that do nothing there, presses camera keys now and then where
// they do nothing on the way, swaps by keys after a move now and then, and
// runs by Enter or Space; while the try runs it Tabs round to a drawing,
// moves it, lets the run play a while and goes back to Skip; once over it
// visits a drawing too. A zoom is now and then pressed until its limit and
// once more. Within 300ms of a refit no camera key is pressed, and no key but
// Tab unless the page has the focus where the watch says; else it goes on to
// the next crumb. Share and the header are Tabbed across, never pressed by
// Enter or Space. What is owed weighs most. While a check is open or a
// control blocked (cameraExtractor.ts, waitFor) it only waits.
import { actions, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { CAMERA_KEYS, cameraKeyOf } from './cameraKeys.ts';
import { cameraCell, type CameraModel } from './cameraExtractor.ts';
import { deadKeyOf, limitKey, segmentActs, stopOf, visitOptions, type Act } from './cameraPlan.ts';
import { stopAt, timeOf, type DeadPlace } from './cameraWords.ts';
import { ARRAY_REPLIES, chooseArrayReply, pickOne, pickWeighted, tally } from './crumbsChoice.ts';
import { startOver } from './crumbsCustom.ts';
import { CRUMBS_PATH } from './crumbsPage.ts';
import { KEYS } from './keyEvents.ts';
import { tabsTo, twoStages } from './keyPlan.ts';
import { planTransition, sameSegment, segmentOf, type Plan, type PlanEvent } from './playPlan.ts';
import { swapActs } from './toolKeyVisits.ts';
import { TOOL_KEYS } from './toolKeys.ts';

/** At most this many acts are looked through in one state before it waits. */
const MOST_ACTS = 12;
/** No camera key within this long of a refit: the client fits again two frames after a new layout. */
const AFTER_REFIT_MS = 300;
const TAB: ActionTemplate = { PressKey: { code: KEYS.tab } };

let plan: Plan<Act> = { status: 'asking', reply: chooseArrayReply(() => 0), from: null, startedOver: false };
const step = (event: PlanEvent<Act>): void => {
  plan = planTransition(plan, event);
};
/** How often each word of the trace (cameraExtractor.ts, did) came up in this run. */
const { add, times } = tally();
/** The crumbs whose game was played, as `reply:<name>`. */
const game = tally();
/** Whether the zoom of the limit act under way was pressed at its limit. */
let pressedAtLimit = false;

const chance = (p: number): boolean => Math.random() < p;
const enterOrSpace = (): number => pickOne([KEYS.enter, KEYS.space]) ?? KEYS.enter;

/** Chooses the next crumb: with the number of stages played least, unseen templates first. */
function chooseNext(): void {
  const played = (two: boolean) => ARRAY_REPLIES.filter((reply) => twoStages(reply) === two).reduce((sum, reply) => sum + game.times(`reply:${reply}`), 0);
  const two = played(true) < played(false);
  step({ type: 'chose', reply: chooseArrayReply((reply) => game.times(`reply:${reply}`), ARRAY_REPLIES.filter((reply) => twoStages(reply) === two)) });
}

/** Whether a camera key must wait: it would come within 300ms of a refit. */
const settling = (view: CameraModel): boolean => view.refittedAt !== null && Date.now() - view.refittedAt < AFTER_REFIT_MS;

/** A key on the focused stop, only when the page has the focus where the watch says; else on to the next crumb. */
function press(view: CameraModel, code: number): ActionTemplate[] {
  if (!view.focusSeen) {
    chooseNext();
    return ['Wait'];
  }
  return [{ PressKey: { code } }];
}

/** The stop of a place for a dead key. */
const placeStop = (view: CameraModel) => (place: DeadPlace) => stopAt(place, view.stops);

/** Whether a drawing shows nothing to move (a tree before a run): keys on it do nothing, so a visit is dropped. */
const blank = (view: CameraModel, drawing: number): boolean =>
  view.cameras.at(drawing)?.status === 'following' && view.views.at(drawing) === null && !settling(view);

/** One action for the act under way; null when it is done without one. */
function doAct(view: CameraModel, act: Act): ActionTemplate[] | null {
  const { watch } = view;
  const replace = (...acts: Act[]): null => {
    step({ type: 'replaced', acts });
    return null;
  };
  // A camera key waits out a refit before its act moves on.
  const camera = act.type === 'visit' || act.type === 'limit' || act.type === 'dead' || (act.type === 'key' && cameraKeyOf(act.code) !== null);
  if (camera && settling(view)) return ['Wait'];
  switch (act.type) {
    case 'key':
      step({ type: 'done' });
      return press(view, act.code);
    case 'visit': {
      const camera = view.cameras.at(act.drawing);
      const time = timeOf(watch.status);
      if (act.left <= 0 || camera === undefined || time === null || blank(view, act.drawing)) return replace();
      const code = pickWeighted(visitOptions(times, { stage: view.cameras.length === 2 ? 'two' : 'one', time, away: view.away.at(act.drawing) === true })) ?? CAMERA_KEYS.up;
      step({ type: 'replaced', acts: [{ ...act, left: act.left - 1 }] });
      return press(view, code);
    }
    case 'limit': {
      const camera = view.cameras.at(act.drawing);
      const key = camera === undefined || act.left <= 0 || blank(view, act.drawing) ? null : limitKey(camera, act.way, pressedAtLimit);
      if (key === null) {
        pressedAtLimit = false;
        return replace();
      }
      pressedAtLimit = camera?.status === 'moved' && (act.way === 'in' ? camera.view.scale >= 3 : camera.view.scale <= 0.3);
      step({ type: 'replaced', acts: [{ ...act, left: act.left - 1 }] });
      return press(view, CAMERA_KEYS[key]);
    }
    case 'dead': {
      const code = deadKeyOf(times, pickWeighted, view.away.some(Boolean), view.resting);
      step({ type: 'done' });
      return code === null ? null : press(view, code);
    }
    case 'hold':
      if (watch.status !== 'running') return replace();
      if (plan.status === 'game' && plan.since === null) step({ type: 'began', at: Date.now() });
      return plan.status === 'game' && plan.since !== null && Date.now() - plan.since >= act.ms ? replace() : ['Wait'];
    case 'swap': {
      // A swap by keys: Enter on a free slot, Right to the next free one, Escape there.
      const keys = swapActs(watch, pickOne(['enter', 'space'] as const) ?? 'enter', pickOne).flatMap((swap): Act[] =>
        swap.type === 'key' && !swap.key.startsWith('digit:') ? [{ type: 'key', stop: swap.stop, code: TOOL_KEYS[swap.key as keyof typeof TOOL_KEYS] }] : swap.type === 'swap' ? [{ type: 'swap' }] : []);
      return replace(...keys);
    }
    case 'run':
      return replace(...(watch.status === 'ready' ? [{ type: 'key', stop: 'run', code: enterOrSpace() } as const] : []));
    case 'skip':
      return replace(...(watch.status === 'running' ? [{ type: 'key', stop: 'skip', code: enterOrSpace() } as const] : []));
    case 'next':
      chooseNext();
      return ['Wait'];
    default:
      return act satisfies never;
  }
}

/** Keeps the plan in step with the page: a crumb shown, and the segment of the game it shows. */
function follow(view: CameraModel): void {
  const { watch, arrival } = view;
  if (arrival === null || watch.status === 'away' || watch.status === 'loading') return;
  const asking = plan.status === 'asking';
  if (asking) step({ type: 'shown', arrival });
  if (asking && plan.status === 'game') game.add([`reply:${watch.board.reply}`]);
  if (plan.status !== 'game' || plan.arrival !== arrival) return;
  const segment = segmentOf(watch.status, watch.status === 'ready' ? watch.stages : null, watch.tries.length);
  if (sameSegment(plan.segment, segment) && plan.acts.length > 0) return;
  // A number still picked is let go first, so a swap's keys pick.
  const held: Act[] = watch.status === 'ready' && watch.board.status === 'picked' ? [{ type: 'key', stop: `slot:${watch.board.slot}`, code: KEYS.escape }] : [];
  pressedAtLimit = false;
  const acts = segmentActs(segment, { drawings: view.cameras.length, over: watch.status === 'over', times, chance, weigh: pickWeighted });
  step({ type: 'planned', segment, acts: [...held, ...acts] });
}

/** One action for the game's acts: Tabs to the stop of the first, then the act. */
function play(view: CameraModel): ActionTemplate[] {
  for (let i = 0; i < MOST_ACTS && plan.status === 'game'; i++) {
    const act = plan.acts.at(0);
    if (act === undefined) return ['Wait'];
    const stop = stopOf(act, placeStop(view));
    const tabs = stop === null ? (act.type === 'dead' ? null : 0) : tabsTo(view.focus, stop, view.stops);
    if (tabs === null) step({ type: 'done' });
    else if (tabs > 0) return [TAB];
    else {
      const action = doAct(view, act);
      if (action !== null) return action;
    }
  }
  return ['Wait'];
}

/** The drawing keys spec's action generator. */
export const cameraActions: ActionGenerator<ActionTemplate> = actions(() => {
  const view = cameraCell.current;
  add(view.did);
  follow(view);
  if (view.waitFor !== null) return ['Wait'];
  switch (plan.status) {
    case 'asking':
      if (!plan.startedOver) {
        step({ type: 'startedOver', from: view.arrival });
        return [startOver(plan.reply)];
      }
      return view.path === CRUMBS_PATH ? ['Reload'] : ['Back'];
    case 'game':
      if (view.path !== CRUMBS_PATH || view.arrival !== plan.arrival) {
        chooseNext();
        return ['Wait'];
      }
      return play(view);
    default:
      return plan satisfies never;
  }
});
