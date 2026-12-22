// Follows one debugger session's timeline as the user steps forward and back,
// plays and moves the slider, as a pure reducer over what the page showed.
// Steps are remembered as first seen, so showing a step again must show the
// same line; steps a buffer loaded are filled in when first shown.
// Contradictions end in `broken`, which steppingConsistent forbids.
import { fetchedThenPlay, inBuffer, jumped, playFrom } from './bufferWatch.ts';
import {
  broken,
  isLineOf,
  latestOf,
  moved,
  withStatus,
  type Broken,
  type Live,
  type Plain,
  type Step,
  type StepAction,
  type StepPage,
  type StepSession,
  type StepWatch,
} from './stepTimeline.ts';

export {
  BUFFER_STEPS,
  type Step,
  type StepAction,
  type SteppedProgram,
  type StepPage,
  type StepSession,
  type StepWatch,
} from './stepTimeline.ts';

export const NO_SESSION: StepWatch = { status: 'noSession' };

const describeButtons = (page: Pick<StepPage, 'backDisabled' | 'forwardDisabled'>): string =>
  `back ${page.backDisabled ? 'disabled' : 'enabled'} and forward ${page.forwardDisabled ? 'disabled' : 'enabled'}`;

/** What Step forward at the latest step led to: a new step, still fetching, the end, or (for stdin) nothing. */
function fetched(state: Plain, page: StepPage): Live | Broken {
  const latest = latestOf(state);
  const { requestId, program } = state;
  if (page.max === latest + 1) {
    if (!isLineOf(page.line, program.lineCount)) {
      return broken(requestId, `expected step ${latest + 1} on a line from 1 to ${program.lineCount}, shown line ${page.line}`);
    }
    const step: Step = { line: page.line, variables: page.variables };
    return { status: 'ready', requestId, program, steps: [...state.steps, step], index: latest + 1 };
  }
  if (page.max !== latest) {
    return broken(requestId, `expected ${latest} or ${latest + 1} as the last step after Step forward, shown ${page.max}`);
  }
  if (!page.active) return withStatus(state, 'finished');
  if (page.forwardDisabled) return withStatus(state, 'fetching');
  if (program.readsInput) return withStatus(state, 'ready');
  return broken(
    requestId,
    `expected a new step, the end or a fetch after Step forward at step ${latest} of ${program.name}, shown nothing new with forward enabled: the step did nothing`,
  );
}

/**
 * The page adds a fetched step, then moves to it: for a moment it still shows
 * the step before, with both buttons disabled and the new step's variables.
 * With no step before, the slider shows index 0 but no line yet. Returns the
 * fetching status this is, or null.
 */
function movingStatus(state: Live, action: StepAction, page: StepPage): 'fetching' | 'fetchingThenPlay' | null {
  const latest = latestOf(state);
  const atLatest = state.status === 'ready' && state.index === latest;
  const status =
    state.status === 'fetching' || (atLatest && action === 'forward')
      ? 'fetching'
      : state.status === 'fetchingThenPlay' || (atLatest && action === 'stepThenPlay')
        ? 'fetchingThenPlay'
        : null;
  if (status === null || page.max !== latest + 1 || page.buffering) return null;
  const shownBefore =
    latest === -1 ? page.index <= 0 && page.line === null : page.index === latest && page.line === state.steps[latest].line;
  return shownBefore && page.active && page.backDisabled && page.forwardDisabled ? status : null;
}

function fromReady(state: Plain, action: StepAction, page: StepPage): Live | Broken {
  if (typeof action === 'object') return jumped(state, action.jumpTo, page);
  const atLatest = state.index === latestOf(state);
  switch (action) {
    case 'forward':
      return atLatest ? fetched(state, page) : moved(state, action);
    case 'back':
    case 'other':
      return moved(state, action);
    case 'play':
      return playFrom(state, page);
    case 'stepThenPlay':
      return atLatest ? fetchedThenPlay(state, page) : playFrom(moved(state, 'forward'), page);
    default:
      return action satisfies never;
  }
}

/** Play is disabled after the end, so stepThenPlay is only Step forward there. */
function fromFinished(state: Plain, action: StepAction, page: StepPage): Live | Broken {
  if (typeof action === 'object') return jumped(state, action.jumpTo, page);
  return moved(state, action === 'stepThenPlay' ? 'forward' : action);
}

/** Play, stepThenPlay and slider jumps during a single fetch are treated as nothing else happening (never generated). */
function advance(state: Live, action: StepAction, page: StepPage): Live | Broken {
  switch (state.status) {
    case 'ready':
      return fromReady(state, action, page);
    case 'fetching':
      return fetched(state, page);
    case 'fetchingThenPlay':
      return fetchedThenPlay(state, page);
    case 'buffering':
      return inBuffer(state, action, page);
    case 'finished':
      return fromFinished(state, action, page);
    default:
      return state satisfies never;
  }
}

/** A step shown for the first time (its line unknown) must be on a line of the program, which is remembered. */
function withShownLine(state: Live, page: StepPage): Live | Broken {
  const { index, program } = state;
  if (index < 0 || page.index !== index || state.steps[index].line !== null) return state;
  if (!isLineOf(page.line, program.lineCount)) {
    return broken(state.requestId, `expected step ${index} on a line from 1 to ${program.lineCount}, shown line ${page.line}`);
  }
  const steps = state.steps.map((step, i) => (i === index ? { ...step, line: page.line } : step));
  return { ...state, steps };
}

/** The step buttons this state expects: the spinner's own rule while it shows. */
function expectedButtons(state: Live, page: StepPage): { backDisabled: boolean; forwardDisabled: boolean } | null {
  const latest = latestOf(state);
  const bothDisabled = { backDisabled: true, forwardDisabled: true };
  switch (state.status) {
    case 'fetching':
    case 'fetchingThenPlay':
      return bothDisabled;
    case 'buffering':
      return page.buffering ? { backDisabled: state.index <= 0, forwardDisabled: state.index === page.max } : bothDisabled;
    case 'ready':
    case 'finished':
      // Both are disabled for a moment after a step or the end arrives (stepControlsRecover bounds it).
      if (page.backDisabled && page.forwardDisabled && state.index === latest) return null;
      return { backDisabled: state.index <= 0, forwardDisabled: state.status === 'finished' && state.index === latest };
    default:
      return state satisfies never;
  }
}

function buttonProblem(state: Live, page: StepPage): string | null {
  const want = expectedButtons(state, page);
  if (want === null || (page.backDisabled === want.backDisabled && page.forwardDisabled === want.forwardDisabled)) return null;
  return `expected ${describeButtons(want)} at step ${state.index} of ${latestOf(state)} (${state.status}), shown ${describeButtons(page)}`;
}

/** What the page shows that this state rules out, or null. Variables are checked apart. */
function pageProblem(state: Live, page: StepPage): string | null {
  const latest = latestOf(state);
  // Before the first step is shown the slider says 0 once there are steps (B11).
  const unshown = state.index === -1 && latest >= 0 && page.index === 0 && page.line === null;
  if (page.max !== latest || (page.index !== state.index && !unshown)) {
    return `expected step ${state.index} of ${latest}, shown step ${page.index} of ${page.max}`;
  }
  if (page.buffering && state.status !== 'buffering') {
    return `expected no buffer (Play's spinner) at step ${state.index} (${state.status}), shown one`;
  }
  if (state.status !== 'buffering' && page.active !== (state.status !== 'finished')) {
    return page.active
      ? `expected the finished session to stay ended, shown Play enabled`
      : `expected the session to go on (Play enabled) at step ${state.index}, shown it ended`;
  }
  const line = state.index === -1 ? null : state.steps[state.index].line;
  if (page.line !== line) {
    return `expected line ${line} at step ${state.index}, shown line ${page.line}`;
  }
  return buttonProblem(state, page);
}

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((item, i) => item === b[i]);

/**
 * Variables are compared only at the latest step (B9: the page shows the
 * latest step's variables at every step), where a remembered null is filled in.
 */
function withVariables(state: Live, page: StepPage): Live | Broken {
  const latest = latestOf(state);
  if (state.index !== latest || latest < 0 || page.variables === null) return state;
  const remembered = state.steps[latest].variables;
  if (remembered === null) {
    const step: Step = { ...state.steps[latest], variables: page.variables };
    return { ...state, steps: [...state.steps.slice(0, latest), step] };
  }
  if (sameList(remembered, page.variables)) return state;
  return broken(
    state.requestId,
    `expected variables [${remembered.join(', ')}] at step ${latest}, shown [${page.variables.join(', ')}]`,
  );
}

/** A new session: an empty timeline in an active session, without a buffer. */
function started(session: NonNullable<StepSession>, page: StepPage): StepWatch {
  const { requestId, program } = session;
  const fresh: Live = { status: 'ready', requestId, program, steps: [], index: -1 };
  const problem = pageProblem(fresh, page);
  return problem === null ? fresh : broken(requestId, `a new session of ${program.name}: ${problem}`);
}

/** The watch after one observed state. Never mutates; returns the same object when nothing changes. */
export function observe(state: StepWatch, session: StepSession, action: StepAction, page: StepPage): StepWatch {
  if (session === null) return state.status === 'noSession' ? state : NO_SESSION;
  if (state.status === 'noSession' || state.requestId !== session.requestId) return started(session, page);
  if (state.status === 'broken') return state;
  const moving = movingStatus(state, action, page);
  if (moving !== null) return withStatus(state, moving);
  const advanced = advance(state, action, page);
  if (advanced.status === 'broken') return advanced;
  const next = withShownLine(advanced, page);
  if (next.status === 'broken') return next;
  const problem = pageProblem(next, page);
  return problem === null ? withVariables(next, page) : broken(state.requestId, problem);
}

const ENDINGS: readonly RegExp[] = [
  /^The program finished with exit code -?\d+\.$/,
  /^The program crashed: /,
  /^The program was stopped after /,
  /^The program was stopped because /,
  /^The program could not be run: /,
  /^The program was stopped\.$/,
];

/** The console line that reports how a program ended, or null. */
export function endLineOf(line: string): string | null {
  return ENDINGS.some((ending) => ending.test(line)) ? line : null;
}

/** The lines a source stepped through, null where a step was loaded but not shown. `ended`: the program finished after the last of them. */
export type Run = { lines: readonly (number | null)[]; ended: boolean };

/**
 * The most known of two runs of the same source, or null when they contradict
 * each other: another line at some step, or steps past the other's end. A
 * null line agrees with anything and is filled in from the other run.
 * Returns `known` itself when it already knew everything `seen` shows.
 */
export function mergeRuns(known: Run, seen: Run): Run | null {
  const [short, long] = seen.lines.length > known.lines.length ? [known, seen] : [seen, known];
  const agrees = (line: number | null, i: number): boolean => {
    const other = long.lines[i];
    return line === null || other === null || line === other;
  };
  if (!short.lines.every(agrees)) return null;
  if (short.lines.length < long.lines.length && short.ended) return null;
  const lines = long.lines.map((line, i) => line ?? short.lines[i] ?? null);
  const ended = known.ended || seen.ended;
  const unchanged = ended === known.ended && lines.length === known.lines.length && lines.every((line, i) => line === known.lines[i]);
  return unchanged ? known : { lines, ended };
}
