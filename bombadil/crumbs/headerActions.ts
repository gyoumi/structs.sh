// Guided Bombadil actions for the header spec (3a.6). It plays the game as
// the playback spec does (playActions.ts, playStep) and now and then turns
// aside to the header (headerPlan.ts): a click on the theme toggle, two at
// once, a click on About, or the pointer brought to rest on About by a drag
// from an empty place (pressed there, released on it), those the run still
// owes in the moment of the game weighing most. That drag selects the text it
// crosses, which is dropped in the next state: on Linux the next press there
// would drag the text and bring no pointer to About. A theme click where the
// stages may rest is held until they have rested 300ms, so the switch is
// compared (recolour.ts). While asking for the next crumb (after startOver)
// it now and then leaves by Go back, and on / may switch the theme before
// coming back. With a slot picked and before a run, moments that last a
// state or two, it waits up to 3s while they owe an aside. An open About is
// left open: the next press closes it. While
// the header's checks are open it only waits; it never turns aside while the
// Speed list is open.
import { actions, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { pickWeighted, tally } from './crumbsChoice.ts';
import { dropSelection } from '../shared/textSelection.ts';
import { click } from './crumbsNav.ts';
import { CRUMBS_PATH, HOME_PATH } from './crumbsPage.ts';
import { headerCell, type HeaderModel } from './headerExtractor.ts';
import { LEFT_AND_BACK, NO_ASIDE, THEME_HOME, asideDue, asideOptions, asideTransition, holdsForRest, type AsideEvent, type AsideState, type Moment } from './headerPlan.ts';
import type { Stages } from './playbackWatch.ts';
import { playStep, type AsideContext } from './playActions.ts';
import { playCell } from './playExtractor.ts';

/** How often each word of the header's trace (headerExtractor.ts, did) came up in this run. */
const { add, times } = tally();
let asides: AsideState = NO_ASIDE;
const step = (event: AsideEvent): void => {
  asides = asideTransition(asides, event);
};
/** The arrival or visit to / whose leaving, or theme switch, was decided already. */
let decided: string | null = null;

/** The rare moment the game waits in, and since when; it waits there at most LINGER_MS. */
let lingering: { key: string; since: number } | null = null;
const LINGER_MS = 3000;

/** Where the pointer is pressed before it is brought to About: an empty place of the page. */
const EMPTY_PLACE = { x: 20, y: 500 };
/** The chance to leave by Go back while asking for a crumb, and to switch the theme on / then: higher while never done. */
const LEAVE = { owed: 0.6, done: 0.25 };
const HOME_SWITCH = { owed: 0.7, done: 0.3 };

/** Whether some aside is still owed in a moment. */
const owesIn = (moment: Moment, stages: Stages, drawn: boolean): boolean => asideOptions(times, moment, stages, drawn).some(([weight, aside]) => aside !== null && weight > 1);

/** A click on the toggle, or null when it cannot be clicked. */
const toggle = (header: HeaderModel): ActionTemplate | null => (header.spots.toggle?.target ? click(header.spots.toggle.target) : null);

/** The pointer brought to rest on About without a press there, or null when it cannot be clicked. */
function hover(header: HeaderModel): ActionTemplate | null {
  const about = header.spots.about;
  if (!about?.target) return null;
  const { x, y } = about.target.point;
  return { MouseDrag: { from: EMPTY_PLACE, to: { x: Math.round(x), y: Math.round(y) }, steps: 3, delayMillis: 10 } };
}

/** Leaving by Go back now and then while asking for a crumb, and a theme switch on / on the way. */
function whileAsking(ctx: AsideContext, header: HeaderModel): ActionTemplate[] | null {
  const key = `${header.path}:${ctx.view.arrival ?? 'away'}`;
  if (decided === key) return null;
  decided = key;
  if (header.path === CRUMBS_PATH) {
    const goBack = ctx.view.targets.goBack;
    const chance = times(LEFT_AND_BACK) === 0 ? LEAVE.owed : LEAVE.done;
    return goBack !== null && Math.random() < chance ? [click(goBack)] : null;
  }
  const action = header.path === HOME_PATH ? toggle(header) : null;
  const chance = times(THEME_HOME) === 0 ? HOME_SWITCH.owed : HOME_SWITCH.done;
  return action !== null && Math.random() < chance ? [action] : null;
}

/** The theme click held for the stages to rest: taken once they have, given up past its time. */
function held(header: HeaderModel, now: number): ActionTemplate[] | null {
  if (asides.status !== 'holding') return null;
  const action = toggle(header);
  if (action === null || now > asides.until || header.moment === null) {
    step({ type: 'broke', now });
    return null;
  }
  if (!header.restful) return ['Wait'];
  step({ type: 'took', aside: asides.aside, now });
  return [action];
}

/** The header's aside for this state, or null to go on with the game. */
function aside(ctx: AsideContext): ActionTemplate[] | null {
  const header = headerCell.current;
  const now = Date.now();
  // The second of two clicks comes in the very next state, before the first is checked.
  if (asides.status === 'second') {
    const action = toggle(header);
    step(action === null ? { type: 'broke', now } : { type: 'tookSecond', now });
    return action === null ? null : [action];
  }
  if (header.selected) return [dropSelection()];
  if (header.waitFor !== null) return ['Wait'];
  if (ctx.asking) return whileAsking(ctx, header);
  if (ctx.view.choice.status !== 'closed' || header.path !== CRUMBS_PATH) return null;
  const holding = held(header, now);
  if (holding !== null) return holding;
  const { moment, stages, drawn } = header;
  if (moment === null || stages === null) return null;
  // A slot picked and the board before a run last a state or two: none is taken just before them while they owe one,
  // and the game waits in them a while, so more than one can come.
  if (ctx.next === 'swap' && moment !== 'picked' && (owesIn('picked', stages, drawn) || owesIn('before', stages, drawn))) return null;
  const rare = (moment === 'picked' || moment === 'before') && owesIn(moment, stages, drawn);
  const lingerKey = `${ctx.view.move ?? ''}:${moment}`;
  if (lingering?.key !== lingerKey) lingering = { key: lingerKey, since: now };
  const wait = rare && now - lingering.since < LINGER_MS ? ['Wait' as const] : null;
  if (!asideDue(asides, now)) return wait;
  const chosen = pickWeighted(asideOptions(times, moment, stages, drawn));
  switch (chosen) {
    case null:
      return wait;
    case 'theme':
    case 'themeTwice': {
      const action = toggle(header);
      if (action === null) return null;
      if (holdsForRest(moment) && !header.restful) {
        step({ type: 'held', aside: chosen, now });
        return ['Wait'];
      }
      step({ type: 'took', aside: chosen, now });
      return [action];
    }
    case 'about': {
      const target = header.spots.about?.target;
      if (!target) return null;
      step({ type: 'took', aside: chosen, now });
      return [click(target)];
    }
    case 'hover': {
      const action = hover(header);
      if (action === null) return null;
      step({ type: 'took', aside: chosen, now });
      return [action];
    }
    default:
      return chosen satisfies never;
  }
}

/** The header spec's action generator. */
export const headerActions: ActionGenerator<ActionTemplate> = actions(() => {
  add(headerCell.current.did);
  return playStep(playCell.current, aside);
});
