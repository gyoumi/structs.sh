// Checkpoint 2b.1 and 2b.2 properties for stepping, playing and moving the
// slider through a debugger session. The timeline model lives in
// stepWatch.ts and bufferWatch.ts (unit tested in Node), the extractor in
// stepExtractor.ts. B8 (the highlight shown in other files) has no property
// yet: see docs/bombadil-findings.md.
import { always, eventually } from '@antithesishq/bombadil';
import { debuggerCell } from './debuggerExtractor.ts';
import { stepCell } from './stepExtractor.ts';
import { endLineOf, mergeRuns, type Run, type StepWatch } from './stepWatch.ts';

const stepWatch = (): StepWatch => stepCell.current.watch;

/** Stepping never contradicts the timeline seen so far (stepWatch.ts's observe). Variables are compared only at the latest step until B9 is fixed. */
export const steppingConsistent = always(
  // A Compile inside a buffer starts a new watch, so the moment before it is checked on its own.
  () => stepWatch().status !== 'broken' && stepCell.current.moment !== 'broken',
);

/** Whenever the watch is in one of these statuses, it leaves them, or its session ends, within 15s. */
function settlesWithin(statuses: readonly StepWatch['status'][]) {
  return always(() => {
    const watch = stepWatch();
    if (!statuses.includes(watch.status) || !('requestId' in watch)) return true;
    const { requestId } = watch;
    return eventually(() => {
      const now = stepWatch();
      return !statuses.includes(now.status) || !('requestId' in now) || now.requestId !== requestId;
    }).within(15, 'seconds');
  });
}

/** A step being fetched (also before a buffer) arrives, or the program ends, within 15s: a step may take 10s. */
export const stepSettles = settlesWithin(['fetching', 'fetchingThenPlay']);

/** A buffer is over within 15s: it loads its steps, reaches the end or waits for input. */
export const bufferSettles = settlesWithin(['buffering']);

/** The step buttons are back to normal: both are disabled for a moment after a step or the end arrives. */
function controlsRecovered(): boolean {
  const watch = stepWatch();
  const page = debuggerCell.current;
  if (page.kind === 'absent') return true;
  switch (watch.status) {
    case 'ready':
      return !page.forwardDisabled;
    case 'finished': {
      const latest = watch.steps.length - 1;
      return (watch.index <= 0 || !page.backDisabled) && (watch.index >= latest || !page.forwardDisabled);
    }
    case 'noSession':
    case 'fetching':
    case 'fetchingThenPlay':
    case 'buffering':
    case 'broken':
      return true;
    default:
      return watch satisfies never;
  }
}

/** Within 5s forward is enabled in a running session, and after the end back and forward work wherever they can. */
export const stepControlsRecover = always(
  () => controlsRecovered() || eventually(controlsRecovered).within(5, 'seconds'),
);

/** A finished session's console says once how the program ended; a running one says nothing of it, nor a buffer until Play is disabled. */
export const endReported = always(() => {
  const watch = stepWatch();
  const page = debuggerCell.current;
  if (page.kind === 'absent') return true;
  const ends = page.consoleLines.filter((line) => endLineOf(line) !== null).length;
  switch (watch.status) {
    case 'finished':
      return ends === 1;
    case 'ready':
    case 'fetching':
    case 'fetchingThenPlay':
      return ends === 0;
    case 'buffering':
      // The end line comes in the same render as Play disabled, just before the spinner goes.
      return ends === (page.playDisabled ? 1 : 0);
    case 'noSession':
    case 'broken':
      return true;
    default:
      return watch satisfies never;
  }
});

// The run known per compiled source (by textHash). Property closures survive
// reloads, unlike extractor state.
const runBySource = new Map<string, Run>();

/** Two sessions of the same source text visit the same lines in the same order, as far as both got (steps a buffer loaded included), and end at the same step. */
export const sameProgramSameSteps = always(() => {
  const { watch, source } = stepCell.current;
  if (source === null || !('steps' in watch)) return true;
  const seen: Run = { lines: watch.steps.map((step) => step.line), ended: watch.status === 'finished' };
  const merged = mergeRuns(runBySource.get(source) ?? { lines: [], ended: false }, seen);
  if (merged === null) return false;
  runBySource.set(source, merged);
  return true;
});
