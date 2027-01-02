// Pure keyboard-only action plans and key-to-event derivation for
// `linked-list-index-drift` on DRIFT_26: exercises Enter-in-input, Enter/Space
// on Add/Remove/Clear/Run/Skip, invalid Enter rejection, Tab sweeps across
// active/frozen/over stops, and lower-wins 3-try scoring in both game orders.
// No Bombadil imports; unit tested in Node.
import { draftOpOf, simulateDrift, validateQueue, type ListOp, type SeenDriftEditor } from './driftChecks.ts';
import type { DriftFocusEvent, DriftFocusWatch, DriftStop } from './driftFocusWatch.ts';
import { DRIFT_GOAL, DRIFT_START, DRIFT_TARGET } from './driftPlan.ts';
import type { DriftWatch, DriftWatchEvent } from './driftWatch.ts';
import { KEYS } from './keyEvents.ts';
import type { SpeedKeyEvent, SpeedKeys } from './speedKeys.ts';
import { TOOL_KEYS } from './toolKeys.ts';

export type DriftKeySubmit = 'enterInInput' | 'enterInValue' | 'enterOnAdd' | 'spaceOnAdd';
export type DriftKeyPress = 'enter' | 'space';

export type DriftKeyAct =
  | { type: 'draft'; kind: 'insert' | 'delete'; value: string; index: string; submitInvalidEnter?: boolean }
  | { type: 'addOp'; op: ListOp; submitBy: DriftKeySubmit }
  | { type: 'remove'; index: number; key: DriftKeyPress }
  | { type: 'clear'; key: DriftKeyPress }
  | { type: 'speed5x' }
  | { type: 'speedSlow' }
  | { type: 'run'; key: DriftKeyPress }
  | { type: 'tab'; count: number }
  | { type: 'hold'; ms: number }
  | { type: 'skip'; key: DriftKeyPress }
  | { type: 'next' };

export type DriftKeyEffect = {
  drift: DriftWatchEvent | null;
  focus: DriftFocusEvent | null;
  words: string[];
};

const NOTHING: DriftKeyEffect = { drift: null, focus: null, words: [] };

const COSTLY_ACTS: readonly DriftKeyAct[] = [
  { type: 'addOp', op: { kind: 'delete', index: 3 }, submitBy: 'enterInInput' },
  { type: 'addOp', op: { kind: 'delete', index: 0 }, submitBy: 'enterOnAdd' },
  { type: 'addOp', op: { kind: 'insert', value: 5, index: 2 }, submitBy: 'spaceOnAdd' },
  { type: 'addOp', op: { kind: 'insert', value: 1, index: 3 }, submitBy: 'enterInValue' },
];

/** Curated keyboard-only acts for `gameIndex`, `tryIndex` (0..2), and game phase. */
export function driftKeyGameActs(
  gameIndex: number,
  tryIndex: number,
  phase: 'before' | 'running' | 'over',
): DriftKeyAct[] {
  if (phase === 'over') return [{ type: 'tab', count: 6 }, { type: 'next' }];
  if (phase === 'running') {
    return tryIndex === 0
      ? []
      : [
          { type: 'tab', count: 2 },
          { type: 'hold', ms: 500 },
          { type: 'skip', key: tryIndex === 1 ? 'enter' : 'space' },
        ];
  }

  const even = gameIndex % 2 === 0;
  if (even) {
    if (tryIndex === 0) {
      return [
        { type: 'draft', kind: 'delete', value: '', index: '4', submitInvalidEnter: true },
        { type: 'addOp', op: { kind: 'insert', value: 9, index: 4 }, submitBy: 'enterInInput' },
        { type: 'addOp', op: { kind: 'delete', index: 4 }, submitBy: 'enterOnAdd' },
        { type: 'remove', index: 0, key: 'enter' },
        { type: 'draft', kind: 'insert', value: '7', index: '1', submitInvalidEnter: true },
        { type: 'clear', key: 'enter' },
        { type: 'addOp', op: { kind: 'insert', value: 5, index: 0 }, submitBy: 'spaceOnAdd' },
        { type: 'speed5x' },
        { type: 'run', key: 'enter' },
      ];
    }
    if (tryIndex === 1) {
      return [{ type: 'clear', key: 'space' }, ...COSTLY_ACTS, { type: 'speedSlow' }, { type: 'run', key: 'space' }];
    }
    return [
      { type: 'clear', key: 'enter' },
      { type: 'addOp', op: { kind: 'delete', index: 0 }, submitBy: 'enterInInput' },
      { type: 'addOp', op: { kind: 'insert', value: 5, index: 2 }, submitBy: 'enterOnAdd' },
      { type: 'addOp', op: { kind: 'insert', value: 99, index: 0 }, submitBy: 'enterInInput' },
      { type: 'remove', index: 2, key: 'space' },
      { type: 'speedSlow' },
      { type: 'run', key: 'enter' },
    ];
  }

  if (tryIndex === 0) {
    return [
      { type: 'addOp', op: { kind: 'delete', index: 0 }, submitBy: 'enterInInput' },
      { type: 'addOp', op: { kind: 'delete', index: 0 }, submitBy: 'enterOnAdd' },
      { type: 'addOp', op: { kind: 'delete', index: 0 }, submitBy: 'spaceOnAdd' },
      { type: 'addOp', op: { kind: 'delete', index: 0 }, submitBy: 'enterInInput' },
      { type: 'draft', kind: 'delete', value: '', index: '0', submitInvalidEnter: true },
      { type: 'clear', key: 'space' },
      { type: 'addOp', op: { kind: 'delete', index: 0 }, submitBy: 'spaceOnAdd' },
      { type: 'addOp', op: { kind: 'insert', value: 5, index: 2 }, submitBy: 'enterInValue' },
      { type: 'speed5x' },
      { type: 'run', key: 'space' },
    ];
  }
  if (tryIndex === 1) {
    return [
      { type: 'clear', key: 'enter' },
      { type: 'addOp', op: { kind: 'insert', value: 5, index: 0 }, submitBy: 'enterOnAdd' },
      { type: 'speedSlow' },
      { type: 'run', key: 'enter' },
    ];
  }
  return [{ type: 'clear', key: 'space' }, ...COSTLY_ACTS, { type: 'speedSlow' }, { type: 'run', key: 'space' }];
}

function removeIndexOf(stop: DriftStop): number | null {
  const match = /^remove:(\d+)$/.exec(stop);
  return match === null ? null : Number(match[1]);
}

function tryAdd(
  watch: Extract<DriftWatch, { status: 'ready' }>,
  seenEditor: SeenDriftEditor,
  word: string,
  refusedWord: string | null,
): DriftKeyEffect {
  const q = validateQueue(DRIFT_START.length, watch.ops);
  if (q.status !== 'valid') return refusedWord ? { drift: null, focus: null, words: [refusedWord] } : NOTHING;
  const d = draftOpOf(seenEditor.kind, seenEditor.valueInput, seenEditor.indexInput, q.endLength);
  if (d.ok) return { drift: { type: 'add', op: d.op }, focus: null, words: [word] };
  return refusedWord ? { drift: null, focus: null, words: [refusedWord] } : NOTHING;
}

/** Derives independent DriftWatch and DriftFocusWatch events from `code` and the prior state. */
export function driftKeyEffectOf(
  code: number,
  watch: DriftWatch,
  focus: DriftFocusWatch,
  stops: readonly DriftStop[],
  seenEditor: SeenDriftEditor | null,
): DriftKeyEffect {
  if (watch.status === 'away' || watch.status === 'loading' || focus.status === 'away') return NOTHING;
  if (code === KEYS.tab) {
    return { drift: null, focus: { type: 'tabbed', stops }, words: ['tab'] };
  }
  if (code !== KEYS.enter && code !== KEYS.space) return NOTHING;
  if (focus.status !== 'on') return NOTHING;
  const key: DriftKeyPress = code === KEYS.enter ? 'enter' : 'space';
  const { stop } = focus;

  if (watch.status === 'ready') {
    if (seenEditor === null) return NOTHING;
    if (stop === 'value' || stop === 'index') {
      return code === KEYS.enter ? tryAdd(watch, seenEditor, 'add:enterInInput', 'add:refused') : NOTHING;
    }
    if (stop === 'add') {
      return tryAdd(watch, seenEditor, `add:${key}`, null);
    }
    const remIdx = removeIndexOf(stop);
    if (remIdx !== null) {
      return remIdx >= 0 && remIdx < watch.ops.length
        ? { drift: { type: 'remove', index: remIdx }, focus: null, words: [`remove:${key}`] }
        : NOTHING;
    }
    if (stop === 'clear') {
      return watch.ops.length > 0
        ? { drift: { type: 'clear' }, focus: null, words: [`clear:${key}`] }
        : NOTHING;
    }
    if (stop === 'run') {
      if (watch.ops.length === 0 || validateQueue(DRIFT_START.length, watch.ops).status !== 'valid') return NOTHING;
      return {
        drift: { type: 'run', sim: simulateDrift(DRIFT_START, DRIFT_TARGET, DRIFT_GOAL, watch.ops) },
        focus: { type: 'sent', stop: 'skip', byKey: true },
        words: [`run:${key}`],
      };
    }
    return NOTHING;
  }

  if (watch.status === 'running' && stop === 'skip') {
    return { drift: { type: 'skip' }, focus: null, words: [`skip:${key}`] };
  }

  return NOTHING;
}

export type DraftResetWatch = { status: 'idle' } | { status: 'expectBlank' };
export type DraftResetEvent =
  | { type: 'added' }
  | { type: 'seen'; valueInput: string; indexInput: string }
  | { type: 'reset' };

export const INITIAL_DRAFT_RESET: DraftResetWatch = { status: 'idle' };
const EXPECT_BLANK: DraftResetWatch = { status: 'expectBlank' };

export function draftResetTransition(state: DraftResetWatch, event: DraftResetEvent): DraftResetWatch {
  switch (event.type) {
    case 'added':
      return state.status === 'expectBlank' ? state : EXPECT_BLANK;
    case 'seen':
      return state.status === 'expectBlank' && event.valueInput === '' && event.indexInput === ''
        ? INITIAL_DRAFT_RESET
        : state;
    case 'reset':
      return state.status === 'idle' ? state : INITIAL_DRAFT_RESET;
    default:
      return event satisfies never;
  }
}

/** Diagnostic when a successful Add failed to clear Value/Index to blank; null otherwise. */
export function draftResetDifference(watch: DraftResetWatch, seen: SeenDriftEditor | null): string | null {
  if (watch.status === 'idle' || seen === null) return null;
  if (seen.valueInput === '' && seen.indexInput === '') return null;
  return `draft inputs not cleared to blank after add: value=${JSON.stringify(seen.valueInput)}, index=${JSON.stringify(seen.indexInput)}`;
}

/** Pure Speed-menu keyboard event when focus is on the Speed stop; null otherwise. */
export function driftSpeedEventOf(
  code: number,
  focus: DriftFocusWatch,
  speed: SpeedKeys,
): SpeedKeyEvent | null {
  if (focus.status !== 'on' || focus.stop !== 'speed') return null;
  if (speed.status === 'closed') {
    if (code === KEYS.enter || code === KEYS.space) return { type: 'opened', at: 'chosen' };
    if (code === TOOL_KEYS.end) return { type: 'opened', at: 'last' };
    if (code === TOOL_KEYS.home) return { type: 'opened', at: 'first' };
    return null;
  }
  if (code === TOOL_KEYS.end) return { type: 'moved', by: 'last' };
  if (code === TOOL_KEYS.home) return { type: 'moved', by: 'first' };
  if (code === KEYS.enter || code === KEYS.space) return { type: 'chose' };
  if (code === KEYS.escape || code === KEYS.tab) return { type: 'dropped' };
  return null;
}
