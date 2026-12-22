// Follows one debugger session's timeline as the user steps forward and back,
// as a pure reducer over what the page showed. Steps are remembered as first
// seen, so stepping back and forward again must show the same lines.
// Contradictions end in `broken`, which steppingConsistent forbids.

/** One step as first seen. `variables` is null while the variable list is not on screen. */
export type Step = { line: number; variables: readonly string[] | null };
export type SteppedProgram = { name: string; lineCount: number; readsInput: boolean };

export type StepWatch =
  | { status: 'noSession' }
  // index is -1 with no steps.
  | { status: 'ready'; requestId: number; program: SteppedProgram; steps: readonly Step[]; index: number }
  // Step forward was clicked at the latest step and the page has not moved to a new one yet.
  | { status: 'fetching'; requestId: number; program: SteppedProgram; steps: readonly Step[]; index: number }
  | { status: 'finished'; requestId: number; program: SteppedProgram; steps: readonly Step[]; index: number }
  | { status: 'broken'; requestId: number; reason: string };

/** What the page shows. `active` is Play being enabled. */
export type StepPage = {
  max: number;
  index: number;
  line: number | null;
  variables: readonly string[] | null;
  active: boolean;
  backDisabled: boolean;
  forwardDisabled: boolean;
};

export type StepAction = 'forward' | 'back' | 'other';

/** The session the page is in, from compileWatch: null unless its compile has started. */
export type StepSession = { requestId: number; program: SteppedProgram } | null;

type Live = Extract<StepWatch, { status: 'ready' | 'fetching' | 'finished' }>;
type Broken = Extract<StepWatch, { status: 'broken' }>;

export const NO_SESSION: StepWatch = { status: 'noSession' };

const broken = (requestId: number, reason: string): Broken => ({ status: 'broken', requestId, reason });

const latestOf = (state: Live): number => state.steps.length - 1;

/** The same timeline in another status; the same object when the status is unchanged. */
const withStatus = (state: Live, status: Live['status']): Live =>
  state.status === status ? state : { ...state, status };

const withIndex = (state: Live, index: number): Live =>
  state.index === index ? state : { ...state, index };

const describeButtons = (page: StepPage): string =>
  `back ${page.backDisabled ? 'disabled' : 'enabled'} and forward ${page.forwardDisabled ? 'disabled' : 'enabled'}`;

/** Back or forward within the steps already seen. Anything else changes nothing. */
function moved(state: Live, action: StepAction): Live {
  if (action === 'forward' && state.index < latestOf(state)) return withIndex(state, state.index + 1);
  if (action === 'back' && state.index > 0) return withIndex(state, state.index - 1);
  return state;
}

const isLineOf = (line: number | null, lineCount: number): line is number =>
  line !== null && Number.isInteger(line) && line >= 1 && line <= lineCount;

/** What Step forward at the latest step led to: a new step, still fetching, the end, or (for stdin) nothing. */
function fetched(state: Live, page: StepPage): Live | Broken {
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
 * With no step before, the slider shows index 0 but no line yet.
 */
function isMovingToStep(state: Live, action: StepAction, page: StepPage): boolean {
  const latest = latestOf(state);
  const fetching = state.status === 'fetching' || (state.status === 'ready' && action === 'forward' && state.index === latest);
  if (!fetching || page.max !== latest + 1) return false;
  const shownBefore =
    latest === -1 ? page.index <= 0 && page.line === null : page.index === latest && page.line === state.steps[latest].line;
  return shownBefore && page.active && page.backDisabled && page.forwardDisabled;
}

function advance(state: Live, action: StepAction, page: StepPage): Live | Broken {
  switch (state.status) {
    case 'ready':
      return action === 'forward' && state.index === latestOf(state) ? fetched(state, page) : moved(state, action);
    case 'fetching':
      return fetched(state, page);
    case 'finished':
      return moved(state, action);
    default:
      return state satisfies never;
  }
}

/**
 * Whether the step buttons are right for this state, else what was expected.
 * The page shows a new step or the end before its fetch is over, so both
 * disabled is accepted at the latest step (stepControlsRecover bounds it).
 */
function buttonProblem(state: Live, page: StepPage): string | null {
  const bothDisabled = page.backDisabled && page.forwardDisabled;
  if (state.status === 'fetching') {
    return bothDisabled ? null : `expected both step buttons disabled while fetching, shown ${describeButtons(page)}`;
  }
  if (bothDisabled && state.index === latestOf(state)) return null;
  const backDisabled = state.index <= 0;
  const forwardDisabled = state.status === 'finished' && state.index === latestOf(state);
  if (page.backDisabled === backDisabled && page.forwardDisabled === forwardDisabled) return null;
  const want = describeButtons({ ...page, backDisabled, forwardDisabled });
  return `expected ${want} at step ${state.index} of ${latestOf(state)} (${state.status}), shown ${describeButtons(page)}`;
}

/** What the page shows that this state rules out, or null. Variables are checked apart. */
function pageProblem(state: Live, page: StepPage): string | null {
  const latest = latestOf(state);
  if (page.max !== latest || page.index !== state.index) {
    return `expected step ${state.index} of ${latest}, shown step ${page.index} of ${page.max}`;
  }
  const active = state.status !== 'finished';
  if (page.active !== active) {
    return active
      ? `expected the session to go on (Play enabled) at step ${state.index}, shown it ended`
      : `expected the finished session to stay ended, shown Play enabled`;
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

/** A new session: an empty timeline in an active session. */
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
  if (isMovingToStep(state, action, page)) return withStatus(state, 'fetching');
  const next = advance(state, action, page);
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

/** The lines a source stepped through. `ended`: the program finished after the last of them. */
export type Run = { lines: readonly number[]; ended: boolean };

/**
 * The most known of two runs of the same source, or null when they contradict
 * each other: another line at some step, or steps past the other's end.
 */
export function mergeRuns(known: Run, seen: Run): Run | null {
  const [short, long] = seen.lines.length > known.lines.length ? [known, seen] : [seen, known];
  if (short.lines.some((line, i) => line !== long.lines[i])) return null;
  if (short.lines.length < long.lines.length && short.ended) return null;
  return { lines: long.lines, ended: known.ended || seen.ended };
}
