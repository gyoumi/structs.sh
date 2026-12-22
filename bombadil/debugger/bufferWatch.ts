// Play, the buffer it starts and slider jumps, as stepWatch.ts's observe
// follows them. Play never moves the index: it loads up to BUFFER_STEPS more
// steps, which stay unseen (line null) until shown. While the spinner shows,
// the slider ignores jumps and only forward and back move the index.
import {
  broken,
  BUFFER_STEPS,
  latestOf,
  moved,
  shownIndexOf,
  withIndex,
  withLoaded,
  withStatus,
  type Broken,
  type Buffering,
  type Live,
  type Plain,
  type StepAction,
  type StepPage,
} from './stepTimeline.ts';

/** The index the page moved to, if it is one of `allowed`, else the state's own. */
function settledIndex(state: Live, allowed: readonly number[], page: StepPage): number {
  const shown = shownIndexOf(page);
  return allowed.includes(shown) ? shown : state.index;
}

/** Forward and back during a buffer. At the latest step known, forward worked only if a step had arrived by then. */
function movedInBuffer(state: Buffering, action: StepAction, page: StepPage): Buffering {
  if (action === 'back' || (action === 'forward' && state.index < latestOf(state))) return moved(state, action);
  if (action === 'forward' && page.max > state.index) {
    return withIndex(state, settledIndex(state, [state.index + 1], page));
  }
  // Just after the spinner went, a jump may have worked.
  if (typeof action === 'object' && !page.buffering) return withIndex(state, settledIndex(state, action.jumpTo, page));
  return state;
}

/** The page shows a step that has just arrived, both buttons disabled and no spinner yet: the buffer is about to start. */
const isAboutToStart = (state: Buffering, page: StepPage): boolean =>
  page.max + 1 === state.from && page.active && page.backDisabled && page.forwardDisabled;

/** One moment of a buffer: the steps loaded so far and whether it is over, and how. */
export function inBuffer(state: Buffering, action: StepAction, page: StepPage): Live | Broken {
  const { requestId, program, from } = state;
  const latest = latestOf(state);
  if (page.max < latest) return broken(requestId, `expected the last step to stay at ${latest} or more in a buffer, shown ${page.max}`);
  if (page.max > from + BUFFER_STEPS - 1) {
    return broken(requestId, `expected a buffer from ${from} steps to load at most ${BUFFER_STEPS}, shown ${page.max + 1} steps`);
  }
  const next = movedInBuffer(state, action, page);
  const count = page.max + 1;
  const loaded: Buffering = count === next.steps.length ? next : { ...next, steps: withLoaded(next.steps, count) };
  if (page.buffering || isAboutToStart(loaded, page)) return loaded;
  if (!page.active) {
    if (count <= from + BUFFER_STEPS - 1) return withStatus(loaded, 'finished');
    return broken(requestId, `expected a buffer that ended the program to load fewer than ${BUFFER_STEPS} steps, shown ${count - from}`);
  }
  if (count === from + BUFFER_STEPS || program.readsInput) return withStatus(loaded, 'ready');
  return broken(
    requestId,
    `expected a buffer from ${from} steps of ${program.name} to load ${BUFFER_STEPS}, shown ${count - from} with the spinner gone and Play enabled: the buffer stopped early`,
  );
}

/** Play in a running session: a buffer, unless BUFFER_STEPS or more steps lie ahead. */
export function playFrom(state: Plain, page: StepPage): Live | Broken {
  const ahead = state.steps.length - state.index;
  if (ahead >= BUFFER_STEPS) return state;
  const { requestId, program, steps, index } = state;
  return inBuffer({ status: 'buffering', requestId, program, steps, index, from: steps.length }, 'other', page);
}

/**
 * Step forward and Play in one tick at the latest step: the step is fetched
 * first, then a buffer starts there. The page may show any moment of it.
 */
export function fetchedThenPlay(state: Plain, page: StepPage): Live | Broken {
  const latest = latestOf(state);
  const { requestId, program } = state;
  if (page.max === latest) {
    if (page.buffering) {
      // The program waits for input: Play starts a buffer that loads nothing.
      if (program.readsInput) return playFrom(withStatus(state, 'ready'), page);
      return broken(requestId, `expected Step forward and Play at step ${latest} to fetch a step first, shown the spinner with no new step`);
    }
    if (!page.active) return withStatus(state, 'finished');
    if (page.forwardDisabled) return withStatus(state, 'fetchingThenPlay');
    if (program.readsInput) return withStatus(state, 'ready');
    return broken(
      requestId,
      `expected a new step, the end or a fetch after Step forward and Play at step ${latest} of ${program.name}, shown nothing new with forward enabled: the step did nothing`,
    );
  }
  if (page.max < latest) return broken(requestId, `expected ${latest} or more as the last step after Step forward and Play, shown ${page.max}`);
  const steps = withLoaded(state.steps, latest + 2);
  const arrived: Buffering = { status: 'buffering', requestId, program, steps, index: latest + 1, from: steps.length };
  return inBuffer(arrived, 'other', page);
}

/** A slider jump in a ready or finished session: the page must be at one of the indexes it allows. */
export function jumped(state: Plain, jumpTo: readonly number[], page: StepPage): Plain | Broken {
  const shown = shownIndexOf(page);
  if (jumpTo.includes(shown)) return withIndex(state, shown);
  const where = page.index <= 0 && page.line === null ? `${page.index} without a line` : `${page.index}`;
  return broken(state.requestId, `expected the slider to land on step ${jumpTo.join(' or ')}, shown step ${where}`);
}
