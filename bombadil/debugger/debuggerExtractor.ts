// Bombadil extractors for the debugger page (/debugger): the Controls bar,
// the console, Ace's text and highlighted line, the file tree, and the
// compile watch, which follows each Compile click through compileWatch.ts.
import type { JSON as JSONValue } from '@antithesishq/bombadil';
import { extract, type Action, type State } from '@antithesishq/bombadil/browser';
import { isDisabledControl } from '../visualiser/extractors.ts';
import { IDLE_WATCH, transition, type CompileWatch, type Program } from './compileWatch.ts';
import { parseCompilerLoad, readOutcome, type DebuggerSnapshot } from './debuggerChecks.ts';
import { E2E_FOLDER, E2E_PROGRAM_NAMES, programNamed, programOfSource } from './programs.ts';

/** Selectors for the debugger's controls, shared with debuggerActions.ts. */
export const DEBUGGER_SELECTORS = {
  compile: '.Onboarding-compileButton',
  play: '.Onboarding-playButton',
  console: '.Onboarding-codeEditor [role="button"][tabindex="0"]',
  fileTree: '.Onboarding-rootContent',
  tourSkip: '.react-joyride__tooltip button[data-action="skip"]',
  theme: 'button.darkmodeButton',
} as const;

type AceEditor = {
  getValue(): string;
  session: { getMarkers(front: boolean): Record<string, { clazz: string; range: { start: { row: number } } }> };
};

const aceEditorOf = (doc: Document): AceEditor | null =>
  (doc.querySelector('.ace_editor') as (Element & { env?: { editor?: AceEditor } }) | null)?.env
    ?.editor ?? null;

/** The highlighted source line, or null. Before the first step the marker sits on row -1. */
function highlightedLine(editor: AceEditor | null): number | null {
  const markers = Object.values(editor?.session.getMarkers(false) ?? {});
  const marker = markers.find((m) => m.clazz === 'current-line-marker');
  return marker && marker.range.start.row >= 0 ? marker.range.start.row + 1 : null;
}

/**
 * The timeline slider's last index and current index. With no steps the slider
 * has max -1 but shows index 0, as MUI clamps the value it renders.
 */
function readTimeline(slider: Element | null): { max: number; index: number } {
  const input = slider?.querySelector('input[type="range"]');
  const numberIn = (name: string) => parseFloat(input?.getAttribute(name) ?? '');
  const max = numberIn('max');
  return { max, index: max === -1 ? -1 : numberIn('aria-valuenow') };
}

/** One entry per console line: the leaf divs of the console's first child. */
function consoleLines(doc: Document): string[] {
  const lines = doc.querySelector(DEBUGGER_SELECTORS.console)?.firstElementChild;
  return lines ? Array.from(lines.children, (line) => line.textContent ?? '') : [];
}

function readDebugger(doc: Document): DebuggerSnapshot {
  const compile = doc.querySelector(DEBUGGER_SELECTORS.compile);
  const bar = compile?.parentElement;
  if (!compile || !bar) return { kind: 'absent' };
  const disabled = (el: Element | null | undefined) => !el || isDisabledControl(el);
  const timeline = readTimeline(bar.querySelector('.MuiSlider-root'));
  return {
    kind: 'present',
    compilerLoad: parseCompilerLoad(bar.querySelector('[role="status"]')?.textContent ?? null),
    compileDisabled: isDisabledControl(compile),
    playDisabled: disabled(bar.querySelector(DEBUGGER_SELECTORS.play)),
    backDisabled: disabled(bar.querySelector('[data-testid="UndoIcon"]')?.closest('button')),
    forwardDisabled: disabled(bar.querySelector('[data-testid="RedoIcon"]')?.closest('button')),
    timelineMax: timeline.max,
    timelineIndex: timeline.index,
    consoleLines: consoleLines(doc),
    highlightedLine: highlightedLine(aceEditorOf(doc)),
  };
}

/** The program open in Ace, or null when no known program is open. */
const openProgramOf = (doc: Document): Program | null => {
  const editor = aceEditorOf(doc);
  return editor ? programOfSource(editor.getValue()) : null;
};

// Bombadil 0.8.1's runtime JSON uses snake_case (`text_content`,
// `accessible_name`) even though its TypeScript types declare camelCase.
function clickLabel(action: Action | null): string | null {
  if (!action || typeof action !== 'object' || !('Click' in action)) return null;
  const fp = action.Click.fingerprint as unknown as Record<string, unknown>;
  const label = fp.accessibleName ?? fp.accessible_name ?? fp.textContent ?? fp.text_content;
  return typeof label === 'string' ? label.trim() : null;
}

/** The custom action that compiles one program and at once supersedes it with another. */
export const SUPERSEDE_ACTION = 'supersedeCompile';

// Likewise, a custom action's `args` are called `arguments` at runtime.
function customArguments(custom: { args: JSONValue[] }): JSONValue[] {
  return (custom as { arguments?: JSONValue[] }).arguments ?? custom.args;
}

type CompileRequest = { kind: 'none' } | { kind: 'compile'; program: Program | null };

/**
 * What the last action compiled. supersedeCompile opens a file and compiles it
 * in one go, before Ace shows the new file, so its program is read by name.
 */
function compileRequestOf(action: Action | null, openProgram: Program | null): CompileRequest {
  if (action && typeof action === 'object' && 'Custom' in action) {
    if (action.Custom.name !== SUPERSEDE_ACTION) return { kind: 'none' };
    return { kind: 'compile', program: programNamed(String(customArguments(action.Custom)[1])) };
  }
  return clickLabel(action) === 'Compile'
    ? { kind: 'compile', program: openProgram }
    : { kind: 'none' };
}

/** The Controls bar, console and highlighted line. */
export const debuggerCell = extract((state): DebuggerSnapshot => readDebugger(state.document));

/** The program open in the editor, if it is one of programs.ts. */
export const openProgramCell = extract((state): Program | null => openProgramOf(state.document));

// Extractors run once per state and their module state resets on reload,
// as the page's compile does.
let watch: CompileWatch = IDLE_WATCH;
let lastRequestId = 0;

function nextWatch(state: State): CompileWatch {
  const openProgram = openProgramOf(state.document);
  const request = compileRequestOf(state.lastAction, openProgram);
  if (request.kind === 'compile') {
    lastRequestId += 1;
    watch = transition(watch, {
      type: 'compileClicked',
      requestId: lastRequestId,
      program: request.program,
    });
  } else if (openProgram !== null) {
    watch = transition(watch, { type: 'fileOpened', name: openProgram.name });
  }
  if (watch.status === 'compiling') {
    const outcome = readOutcome(watch.program, readDebugger(state.document));
    if (outcome !== null) {
      watch = transition(watch, { type: 'settled', requestId: watch.requestId, outcome });
    }
  }
  return watch;
}

/** The compile being followed: idle, compiling, started or rejected. */
export const compileWatchCell = extract((state): CompileWatch => nextWatch(state));

/** Whether the last action clicked the onboarding tour's Skip button. */
export const tourSkipClickedCell = extract(
  (state): boolean => clickLabel(state.lastAction) === 'Skip',
);

/** Whether the onboarding tour's tooltip is shown. */
export const tourOpenCell = extract(
  (state): boolean => state.document.querySelector(DEBUGGER_SELECTORS.tourSkip) !== null,
);

/** Whether localStorage holds the e2e folder with every e2e program. */
export const fileSystemSeededCell = extract((state): boolean => {
  try {
    const raw = state.window.localStorage.getItem('fileSystem');
    const root = raw ? (JSON.parse(raw) as { children?: Record<string, unknown> }) : null;
    const folder = root?.children?.[E2E_FOLDER] as { children?: Record<string, unknown> } | undefined;
    return E2E_PROGRAM_NAMES.every((name) => folder?.children?.[name] !== undefined);
  } catch {
    return false;
  }
});

/** Whether the page is on the debugger route. */
export const debuggerRouteCell = extract((state): boolean =>
  /^\/debugger(?:\/|$)/.test(state.window.location.pathname),
);
