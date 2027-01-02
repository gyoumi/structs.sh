// Pure keyboard focus state machine for `linked-list-index-drift` on /crumbs:
// tracks the page's Tab stops in DOM order (header, OperationBuilder fields,
// enabled Add/Clear/Remove buttons, drawing, playback toolbar, slider once a
// run is loaded, Speed, and Run/Skip/Share) and checks that document focus
// and keyboard focus rings match after every Tab or focus transfer.
// No Bombadil imports; unit tested in Node.

export type DriftStop =
  | 'goBack'
  | 'home'
  | 'about'
  | 'theme'
  | 'kind'
  | 'value'
  | 'index'
  | 'add'
  | 'clear'
  | `remove:${number}`
  | 'drawing:0'
  | 'toolbar'
  | 'slider'
  | 'speed'
  | 'run'
  | 'skip'
  | 'share';

export type DriftStopFacts = {
  game: 'ready' | 'running' | 'over';
  kind: 'insert' | 'delete';
  addEnabled: boolean;
  clearEnabled: boolean;
  removeCount: number;
  loaded: boolean;
  runEnabled: boolean;
};

/** The Tab stops of the index-drift page now, in DOM order. */
export function driftStopsOf(facts: DriftStopFacts): DriftStop[] {
  const { game, kind, addEnabled, clearEnabled, removeCount, loaded, runEnabled } = facts;
  return [
    'goBack',
    'home',
    'about',
    'theme',
    ...(game === 'ready'
      ? [
          'kind' as const,
          ...(kind === 'insert' ? ['value' as const] : []),
          'index' as const,
          ...(addEnabled ? ['add' as const] : []),
          ...(clearEnabled ? ['clear' as const] : []),
          ...Array.from({ length: Math.max(0, removeCount) }, (_, i): DriftStop => `remove:${i}`),
        ]
      : []),
    'drawing:0',
    'toolbar',
    ...(loaded ? ['slider' as const] : []),
    'speed',
    ...(game === 'ready'
      ? runEnabled
        ? ['run' as const]
        : []
      : game === 'running'
        ? ['skip' as const]
        : ['share' as const]),
  ];
}

export type DriftFocusWatch =
  | { status: 'away' }
  | { status: 'nowhere'; from: DriftStop | null }
  | { status: 'wrapped' }
  | { status: 'on'; stop: DriftStop; byKey: boolean };

export type DriftFocusEvent =
  | { type: 'arrived' }
  | { type: 'left' }
  | { type: 'tabbed'; stops: readonly DriftStop[] }
  | { type: 'sent'; stop: DriftStop; byKey: boolean }
  | { type: 'stops'; stops: readonly DriftStop[] }
  | { type: 'seen'; stop: DriftStop | null };

export const DRIFT_AWAY: DriftFocusWatch = { status: 'away' };
const ARRIVED: DriftFocusWatch = { status: 'nowhere', from: null };
const WRAPPED: DriftFocusWatch = { status: 'wrapped' };

const GROUPS = [
  'goBack',
  'home',
  'about',
  'theme',
  'kind',
  'value',
  'index',
  'add',
  'clear',
  'remove',
  'drawing',
  'toolbar',
  'slider',
  'speed',
  'run',
  'skip',
  'share',
];

function rankOf(stop: DriftStop): [number, number] {
  const [kind, index] = stop.split(':');
  return [GROUPS.indexOf(kind), index === undefined ? 0 : Number(index)];
}

/** Whether stop `a` comes after stop `b` in the fixed DOM order. */
export function driftComesAfter(a: DriftStop, b: DriftStop): boolean {
  const [ga, ia] = rankOf(a);
  const [gb, ib] = rankOf(b);
  return ga !== gb ? ga > gb : ia > ib;
}

/** The first of `stops` after `place` (null: the first of all), or null when none is. */
export function driftFirstAfter(stops: readonly DriftStop[], place: DriftStop | null): DriftStop | null {
  return stops.find((stop) => place === null || driftComesAfter(stop, place)) ?? null;
}

function gone(
  state: Extract<DriftFocusWatch, { status: 'on' }>,
  stops: readonly DriftStop[],
): DriftFocusWatch {
  if (state.stop === 'skip') {
    const heir = stops.find((s) => s === 'run') ?? stops.find((s) => s === 'share');
    return heir === undefined ? { status: 'nowhere', from: 'skip' } : { status: 'on', stop: heir, byKey: state.byKey };
  }
  return { status: 'nowhere', from: state.stop };
}

function tabbed(
  state: Exclude<DriftFocusWatch, { status: 'away' }>,
  stops: readonly DriftStop[],
): DriftFocusWatch {
  if (stops.length === 0) return state;
  switch (state.status) {
    case 'wrapped':
      return { status: 'on', stop: stops[0], byKey: true };
    case 'nowhere':
    case 'on': {
      const next = driftFirstAfter(stops, state.status === 'on' ? state.stop : state.from);
      return next === null ? WRAPPED : { status: 'on', stop: next, byKey: true };
    }
    default:
      return state satisfies never;
  }
}

export function driftFocusTransition(state: DriftFocusWatch, event: DriftFocusEvent): DriftFocusWatch {
  if (event.type === 'arrived') return state.status === 'nowhere' && state.from === null ? state : ARRIVED;
  if (state.status === 'away') return state;
  switch (event.type) {
    case 'left':
      return DRIFT_AWAY;
    case 'tabbed':
      return tabbed(state, event.stops);
    case 'sent':
      return state.status === 'on' && state.stop === event.stop && state.byKey === event.byKey
        ? state
        : { status: 'on', stop: event.stop, byKey: event.byKey };
    case 'stops':
      return state.status === 'on' && !event.stops.includes(state.stop) ? gone(state, event.stops) : state;
    case 'seen':
      return state.status === 'wrapped' && event.stop === 'goBack'
        ? { status: 'on', stop: 'goBack', byKey: true }
        : state;
    default:
      return event satisfies never;
  }
}

export type SeenDriftFocus = { stop: DriftStop | 'other' | null; label: string; ring: boolean; inView?: boolean };

const shown = (seen: SeenDriftFocus): string =>
  seen.stop === null
    ? 'nothing is focused'
    : seen.stop === 'other'
      ? `"${seen.label}" (no stop) is focused`
      : `${seen.stop} is focused`;

/** How the page's focus differs from the watch, in words; null when it matches. */
export function driftFocusDifference(watch: DriftFocusWatch, seen: SeenDriftFocus): string | null {
  switch (watch.status) {
    case 'away':
      return null;
    case 'nowhere':
      return seen.stop === null ? null : `Nothing should be focused, but ${shown(seen)}`;
    case 'wrapped':
      return seen.stop === null || seen.stop === 'goBack'
        ? null
        : `Nothing or goBack should be focused after the last stop, but ${shown(seen)}`;
    case 'on':
      if (seen.stop !== watch.stop) return `${watch.stop} should be focused, but ${shown(seen)}`;
      if (watch.byKey && !seen.ring) return `${watch.stop} is focused by a key but shows no focus ring`;
      return watch.byKey && seen.inView === false ? `${watch.stop} is focused by a key but outside the viewport` : null;
    default:
      return watch satisfies never;
  }
}

/** Whether the page has the focus on the stop the watch says, so a key pressed now lands there. */
export const isDriftFocusSeen = (watch: DriftFocusWatch, seen: SeenDriftFocus['stop']): boolean =>
  watch.status === 'on' && watch.stop === seen;

/** Exact Tab count from `focus` to `target` across `stops`, or null when away or `target` is absent. */
export function driftTabsTo(
  focus: DriftFocusWatch,
  target: DriftStop,
  stops: readonly DriftStop[],
): number | null {
  if (focus.status === 'away' || !stops.includes(target)) return null;
  if (focus.status === 'on' && focus.stop === target) return 0;
  let cur: DriftFocusWatch = focus;
  for (let steps = 1; steps <= stops.length + 2; steps += 1) {
    cur = driftFocusTransition(cur, { type: 'tabbed', stops });
    if (cur.status === 'on' && cur.stop === target) return steps;
  }
  return null;
}

/** Reconciles a Tab pressed in the same frame a run ended by itself across `before`, overlap, or `now`. */
export function driftTabAcrossEnd(
  state: DriftFocusWatch,
  before: readonly DriftStop[],
  now: readonly DriftStop[],
  seen: SeenDriftFocus,
): DriftFocusWatch {
  const tabAmong = (stops: readonly DriftStop[]): DriftFocusWatch => {
    const events: DriftFocusEvent[] = [
      { type: 'stops', stops },
      { type: 'tabbed', stops },
      { type: 'stops', stops: now },
    ];
    return events.reduce(driftFocusTransition, state);
  };
  const first = tabAmong(before);
  const between = before.filter((stop) => now.includes(stop));
  return (
    [first, tabAmong(between), tabAmong(now)].find(
      (watch) => driftFocusDifference(watch, { ...seen, ring: true, inView: true }) === null,
    ) ?? first
  );
}
