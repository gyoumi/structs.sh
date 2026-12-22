// Bombadil extractor for stepping through a debugger session (2b.1): runs
// stepWatch.ts's observe once per state, fed by the compile watch sessionCell
// has just updated and by the last action. Its module state resets on
// reload, as the page's session does.
import { extract, type Action, type State } from '@antithesishq/bombadil/browser';
import { compiledSession, readDebugger } from './debuggerExtractor.ts';
import { textHash } from './editorExtractor.ts';
import { NO_SESSION, observe, type StepAction, type StepPage, type StepSession, type StepWatch } from './stepWatch.ts';

/** The step buttons' icons; the buttons have no label. */
export const STEP_ICONS = {
  back: '[data-testid="UndoIcon"]',
  forward: '[data-testid="RedoIcon"]',
} as const;

/**
 * Source that reads stdin: sum_input.c and the bundled list_length_recursive.c
 * call scanf. Such a program may wait at a step for console input.
 */
const READS_INPUT = /\b(?:scanf|getchar|fgets|gets|getline|fgetc|getc|fread)\s*\(|\bstdin\b/;

/** The step buttons' fingerprints are the same, so a click is told apart by the button under its point. */
function stepActionOf(action: Action | null, doc: Document): StepAction {
  if (!action || typeof action !== 'object' || !('Click' in action)) return 'other';
  const { x, y } = action.Click.point;
  const button = doc.elementFromPoint(x, y)?.closest('button');
  if (button?.querySelector(STEP_ICONS.forward)) return 'forward';
  if (button?.querySelector(STEP_ICONS.back)) return 'back';
  return 'other';
}

/**
 * The Configure tab's Stack Variable list, one `type name` per variable, or
 * null when that tab or section is not shown.
 */
function readVariables(doc: Document): string[] | null {
  const selected = doc.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim();
  if (selected !== 'Configure') return null;
  const header = Array.from(doc.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === 'Stack Variable',
  );
  const section = header?.nextElementSibling;
  if (!section) return null;
  return Array.from(section.querySelectorAll('.syntax-highlighter-custom'), (el) => el.textContent?.trim() ?? '');
}

const lineCountOf = (text: string): number => text.split('\n').length;

/** The started session from the compile watch, with its compiled source's hash. */
function sessionOf(): { session: StepSession; source: string | null } {
  const { watch, text } = compiledSession();
  if (watch.status !== 'started') return { session: null, source: null };
  const { name } = watch.program;
  const program = { name, lineCount: lineCountOf(text), readsInput: READS_INPUT.test(text) };
  return { session: { requestId: watch.requestId, program }, source: textHash(text) };
}

/** A type with mutable arrays, as extract's JSON type needs. The values are never mutated. */
type Writable<T> = T extends readonly (infer U)[]
  ? Writable<U>[]
  : T extends object
    ? { -readonly [K in keyof T]: Writable<T[K]> }
    : T;

export type StepModel = {
  watch: Writable<StepWatch>;
  /** The last action, as far as stepping goes. */
  action: StepAction;
  /** The hash of the source the session runs, or null without a session. */
  source: string | null;
};

let stepWatch: StepWatch = NO_SESSION;

function nextStepModel(state: State): StepModel {
  const action = stepActionOf(state.lastAction, state.document);
  const { session, source } = sessionOf();
  const page = readDebugger(state.document);
  // While the page is loading there is nothing to compare; a reload has reset the watch anyway.
  if (page.kind === 'present') {
    const shown: StepPage = {
      max: page.timelineMax,
      index: page.timelineIndex,
      line: page.highlightedLine,
      variables: readVariables(state.document),
      active: !page.playDisabled,
      backDisabled: page.backDisabled,
      forwardDisabled: page.forwardDisabled,
    };
    stepWatch = observe(stepWatch, session, action, shown);
  }
  return { watch: stepWatch as Writable<StepWatch>, action, source };
}

/** The step watch, the last step action and the session's source. Registered after sessionCell, which it reads. */
export const stepCell = extract((state): StepModel => nextStepModel(state));
