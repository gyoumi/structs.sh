// Guided 100% keyboard-only Bombadil actions for `linked-list-index-drift`:
// executes curated OperationBuilder keyboard sequences (Tab navigation,
// keyboard kind switching, Value/Index Backspace & TypeText, Enter-in-input,
// Enter/Space on Add/Remove/Clear/Run/Skip, invalid Enter rejection, keyboard
// 5x Speed selection via Enter -> End -> Enter, and over-phase Tab sweep past
// Share without activating it). Zero Click actions; works on desktop and phone.
import { actions, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { startOver } from './crumbsCustom.ts';
import { CRUMBS_PATH } from './crumbsPage.ts';
import { driftTabsTo, type DriftStop } from './driftFocusWatch.ts';
import { driftKeyCell, type DriftKeyModel } from './driftKeyExtractor.ts';
import { driftKeyGameActs, type DriftKeyAct, type DriftKeyPress } from './driftKeyPlan.ts';
import { KEYS } from './keyEvents.ts';
import { FASTEST } from './runGuards.ts';
import { SPEEDS } from './speedChoice.ts';
import { TOOL_KEYS } from './toolKeys.ts';

const SLOWEST = SPEEDS[0];
const TAB: ActionTemplate = { PressKey: { code: KEYS.tab } };
const BACKSPACE: ActionTemplate = { PressKey: { code: 8 } };
const ENTER: ActionTemplate = { PressKey: { code: KEYS.enter } };
const SPACE: ActionTemplate = { PressKey: { code: KEYS.space } };
const ESCAPE: ActionTemplate = { PressKey: { code: KEYS.escape } };
const HOME: ActionTemplate = { PressKey: { code: TOOL_KEYS.home } };
const END: ActionTemplate = { PressKey: { code: TOOL_KEYS.end } };
const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pressAction = (key: DriftKeyPress): ActionTemplate => (key === 'enter' ? ENTER : SPACE);

type Plan =
  | { status: 'asking'; from: string | null; startedOver: boolean }
  | { status: 'game'; arrival: string; segKey: string; acts: DriftKeyAct[]; since: number | null };

let gameIndex = 0;
let plan: Plan = { status: 'asking', from: null, startedOver: false };

function resetToNext(arrival: string | null): void {
  gameIndex += 1;
  plan = { status: 'asking', from: arrival, startedOver: false };
}

function stepDone(): void {
  if (plan.status === 'game') plan = { ...plan, acts: plan.acts.slice(1), since: null };
}

function heldFor(): number {
  if (plan.status !== 'game') return 0;
  if (plan.since === null) plan = { ...plan, since: Date.now() };
  return Date.now() - (plan.since ?? Date.now());
}

/** Tabs to `target`; returns `'ready'` once focused and seen, `'missing'` if absent, or the Tab/Wait action. */
function reachStop(view: DriftKeyModel, target: DriftStop): 'ready' | 'missing' | ActionTemplate[] {
  const tabs = driftTabsTo(view.focus, target, view.stops);
  if (tabs === null) return 'missing';
  if (tabs > 0) return [TAB];
  if (!view.focusSeen) {
    resetToNext(view.arrival);
    return ['Wait'];
  }
  return 'ready';
}

/** Switches `<select aria-label="Operation">` to `want` via real keyboard PressKey (`'d'` / `'i'`). */
function driveKind(view: DriftKeyModel, current: 'insert' | 'delete', want: 'insert' | 'delete'): ActionTemplate[] | null {
  if (current === want) return null;
  const reached = reachStop(view, 'kind');
  if (reached !== 'ready') return reached === 'missing' ? ['Wait'] : reached;
  return [{ PressKey: { code: want === 'delete' ? 68 : 73 } }];
}

/** Drives `<input>` (`value` or `index`) to `want` via Tab, Backspace, and TypeText. */
function driveInput(
  view: DriftKeyModel,
  which: 'value' | 'index',
  current: string,
  want: string,
): ActionTemplate[] | null {
  if (current === want) return null;
  const reached = reachStop(view, which);
  if (reached !== 'ready') return reached === 'missing' ? ['Wait'] : reached;
  if (!want.startsWith(current) || current.length > want.length) return [BACKSPACE];
  const rest = want.slice(current.length);
  return [{ TypeText: { text: { Regexp: escapeRegex(rest) } } }];
}

function doAct(view: DriftKeyModel, act: DriftKeyAct): ActionTemplate[] | null {
  const seen = view.seen;
  if (seen === null) return ['Wait'];
  const { editor, spots } = seen;

  if (view.speedKeys.status === 'open' && act.type !== 'speed5x' && act.type !== 'speedSlow') {
    return [ESCAPE];
  }

  switch (act.type) {
    case 'draft': {
      const kAct = driveKind(view, editor.kind, act.kind);
      if (kAct !== null) return kAct;
      if (act.kind === 'insert') {
        const vAct = driveInput(view, 'value', editor.valueInput, act.value);
        if (vAct !== null) return vAct;
      }
      const iAct = driveInput(view, 'index', editor.indexInput, act.index);
      if (iAct !== null) return iAct;
      if (heldFor() < 150) return ['Wait'];
      if (act.submitInvalidEnter) {
        const reached = reachStop(view, 'index');
        if (reached !== 'ready') return reached === 'missing' ? ['Wait'] : reached;
        stepDone();
        return [ENTER];
      }
      stepDone();
      return null;
    }
    case 'addOp': {
      const kAct = driveKind(view, editor.kind, act.op.kind);
      if (kAct !== null) return kAct;
      if (act.op.kind === 'insert') {
        const vAct = driveInput(view, 'value', editor.valueInput, String(act.op.value));
        if (vAct !== null) return vAct;
      }
      const iAct = driveInput(view, 'index', editor.indexInput, String(act.op.index));
      if (iAct !== null) return iAct;
      if (editor.addDisabled) {
        stepDone();
        return null;
      }
      const target: DriftStop =
        act.submitBy === 'enterInValue' ? 'value' : act.submitBy === 'enterInInput' ? 'index' : 'add';
      const reached = reachStop(view, target);
      if (reached !== 'ready') return reached === 'missing' ? (stepDone(), null) : reached;
      stepDone();
      return [act.submitBy === 'spaceOnAdd' ? SPACE : ENTER];
    }
    case 'remove': {
      const reached = reachStop(view, `remove:${act.index}`);
      if (reached === 'missing') {
        stepDone();
        return null;
      }
      if (reached !== 'ready') return reached;
      stepDone();
      return [pressAction(act.key)];
    }
    case 'clear': {
      if (editor.clearDisabled) {
        stepDone();
        return null;
      }
      const reached = reachStop(view, 'clear');
      if (reached === 'missing') {
        stepDone();
        return null;
      }
      if (reached !== 'ready') return reached;
      stepDone();
      return [pressAction(act.key)];
    }
    case 'speed5x':
    case 'speedSlow': {
      const want = act.type === 'speed5x' ? FASTEST : SLOWEST;
      const moveKey = act.type === 'speed5x' ? END : HOME;
      if (spots.speed === null || (view.speedKeys.status === 'closed' && view.speedKeys.speed === want)) {
        stepDone();
        return null;
      }
      if (view.speedKeys.status === 'open') {
        return [view.speedKeys.lit === want ? ENTER : moveKey];
      }
      const reached = reachStop(view, 'speed');
      if (reached !== 'ready') return reached === 'missing' ? (stepDone(), null) : reached;
      return [ENTER];
    }
    case 'run': {
      if (view.status !== 'ready' || editor.runDisabled) {
        stepDone();
        return null;
      }
      const reached = reachStop(view, 'run');
      if (reached === 'missing') {
        stepDone();
        return null;
      }
      if (reached !== 'ready') return reached;
      stepDone();
      return [pressAction(act.key)];
    }
    case 'tab': {
      if (act.count <= 0) {
        stepDone();
        return null;
      }
      if (plan.status === 'game') {
        plan = {
          ...plan,
          acts: act.count > 1 ? [{ type: 'tab', count: act.count - 1 }, ...plan.acts.slice(1)] : plan.acts.slice(1),
          since: null,
        };
      }
      return [TAB];
    }
    case 'hold': {
      if (view.status !== 'running') {
        stepDone();
        return null;
      }
      return heldFor() >= act.ms ? (stepDone(), null) : ['Wait'];
    }
    case 'skip': {
      if (view.status !== 'running') {
        stepDone();
        return null;
      }
      const reached = reachStop(view, 'skip');
      if (reached === 'missing') return ['Wait'];
      if (reached !== 'ready') return reached;
      stepDone();
      return [pressAction(act.key)];
    }
    case 'next': {
      resetToNext(view.arrival);
      return ['Wait'];
    }
    default:
      return act satisfies never;
  }
}

function follow(view: DriftKeyModel): void {
  if (view.arrival === null || view.loading) return;
  if (plan.status === 'asking') {
    if (plan.startedOver && plan.from !== view.arrival && view.seen !== null) {
      plan = { status: 'game', arrival: view.arrival, segKey: '', acts: [], since: null };
    }
    return;
  }
  if (view.seen === null) return;
  if (plan.arrival !== view.arrival) {
    plan = { status: 'asking', from: view.arrival, startedOver: false };
    return;
  }
  const phase = view.status === 'over' ? 'over' : view.status === 'running' || view.status === 'scoring' ? 'running' : 'before';
  const segKey = `${phase}:${view.triesCount}`;
  if (plan.segKey !== segKey) {
    plan = { ...plan, segKey, acts: driftKeyGameActs(gameIndex, view.triesCount, phase), since: null };
  }
}

export const driftKeyActions: ActionGenerator<ActionTemplate> = actions(() => {
  const view = driftKeyCell.current;
  follow(view);
  if (plan.status === 'asking' && plan.startedOver && plan.from === view.arrival) {
    return view.path === CRUMBS_PATH ? ['Reload'] : ['Back'];
  }
  if (view.waitFor !== null) return ['Wait'];
  switch (plan.status) {
    case 'asking':
      if (!plan.startedOver) {
        plan = { status: 'asking', from: view.arrival, startedOver: true };
        return [startOver('index-drift')];
      }
      return view.path === CRUMBS_PATH ? ['Reload'] : ['Back'];
    case 'game': {
      if (view.status === 'scoring') return ['Wait'];
      for (let i = 0; i < 8; i += 1) {
        const first = plan.status === 'game' ? plan.acts.at(0) : undefined;
        if (first === undefined) return ['Wait'];
        const res = doAct(view, first);
        if (res !== null) return res;
      }
      return ['Wait'];
    }
    default:
      return plan satisfies never;
  }
});
