// Guided Bombadil actions for the debugger page (/debugger). The onboarding
// tour, an unseeded file system and a closed root folder are dealt with first.
// Then they open folders and files, click Compile, wait, toggle the theme and
// now and then reload. A running compile is mostly left to finish, but is
// sometimes interrupted by another Compile (at most twice per compile, since
// each one queues real clang work), a file switch or a reload; supersedeCompile
// does so within one action. They never click Play, the step buttons or the
// slider, or type into the console: stepping is checkpoint 2b.
import {
  actions,
  extract,
  registerCustomAction,
  weighted,
  type ActionTemplate,
} from '@antithesishq/bombadil/browser';
import { reload, waitOnce } from '@antithesishq/bombadil/browser/defaults/actions';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { clickTarget, type ClickTarget } from '../visualiser/clickTarget.ts';
import {
  compileWatchCell,
  DEBUGGER_SELECTORS,
  fileSystemSeededCell,
  openProgramCell,
  SUPERSEDE_ACTION,
} from './debuggerExtractor.ts';
import type { CompileWatch, ExpectedOutcome } from './compileWatch.ts';
import { SEEDED_FILE_SYSTEM } from './programs.ts';

type Compiling = Extract<CompileWatch, { status: 'compiling' }>;

/** Compile clicks allowed to interrupt one running compile. */
const MAX_COMPILE_INTERRUPTIONS = 2;

/** Only every this many compile requests may be interrupted. */
const INTERRUPTIBLE_EVERY = 3;

type ClickTargets = {
  tourSkip: ClickTarget[];
  rootFolder: { target: ClickTarget | null; expanded: boolean } | null;
  closedFolders: ClickTarget[];
  openFolders: ClickTarget[];
  files: ClickTarget[];
  compileErrorFile: ClickTarget[];
  validFiles: ClickTarget[];
  validFileNames: string[];
  compile: ClickTarget[];
  theme: ClickTarget[];
};

/** Every clickable target on the debugger page, grouped by what it does. */
const clickableTargets = extract((state): ClickTargets => {
  const doc = state.document;
  const target = (el: Element | null | undefined) =>
    el ? clickTarget(doc, state.window, el) : null;
  const targetsOf = (elements: Iterable<Element | null | undefined>): ClickTarget[] =>
    Array.from(elements, target).filter((t): t is ClickTarget => t !== null);
  const all = (selector: string) => Array.from(doc.querySelectorAll(selector));
  const tree = DEBUGGER_SELECTORS.fileTree;

  // A folder row is its expand icon's button plus its name; children follow it when open.
  const folderRows = all(`${tree} [data-testid="ExpandMoreIcon"]`).flatMap((icon) => {
    const row = icon.closest('button')?.parentElement;
    return row ? [{ name: row.querySelector('p'), expanded: row.nextElementSibling !== null }] : [];
  });
  const [root, ...subfolders] = folderRows;
  const fileNames = all(`${tree} [data-testid="InsertDriveFileIcon"]`).map((icon) =>
    icon.parentElement?.querySelector('p'),
  );
  return {
    tourSkip: targetsOf(all(DEBUGGER_SELECTORS.tourSkip)),
    rootFolder: root ? { target: target(root.name), expanded: root.expanded } : null,
    closedFolders: targetsOf(subfolders.filter((f) => !f.expanded).map((f) => f.name)),
    openFolders: targetsOf(subfolders.filter((f) => f.expanded).map((f) => f.name)),
    files: targetsOf(fileNames),
    compileErrorFile: targetsOf(fileNames.filter((p) => p?.textContent === 'compile_error.c')),
    validFiles: targetsOf(fileNames.filter((p) => p?.textContent !== 'compile_error.c')),
    validFileNames: fileNames.flatMap((p) =>
      p?.textContent && p.textContent !== 'compile_error.c' ? [p.textContent] : [],
    ),
    compile: targetsOf(all(DEBUGGER_SELECTORS.compile)),
    theme: targetsOf(all(DEBUGGER_SELECTORS.theme)),
  };
});

const toClick = ({ fingerprint, point }: ClickTarget): ActionTemplate => ({
  Click: { fingerprint, point },
});

const clicksOn = (pick: (targets: ClickTargets) => ClickTarget[]) =>
  actions(() => pick(clickableTargets.current).map(toClick));

/** Waiting again and again, unlike `waitOnce`, which never waits twice in a row. */
const wait = actions((): ActionTemplate[] => ['Wait']);

/**
 * Writes the seeded file system (bundled examples plus e2e programs) and
 * reloads. The tour only runs on a first visit and may not have appeared yet,
 * so it is made to run again.
 */
const seedFileSystem = registerCustomAction(
  'seedFileSystem',
  async (_doc: Document, win: Window) => {
    win.localStorage.setItem('fileSystem', JSON.stringify(SEEDED_FILE_SYSTEM));
    win.localStorage.removeItem('Onboarding');
    win.location.reload();
  },
);

/**
 * Opens and compiles `first`, then `second`, in one go. clang takes about as
 * long as two or three separate actions, so clicking them one by one rarely
 * supersedes a compile before it settles.
 */
const supersedeCompile = registerCustomAction(
  SUPERSEDE_ACTION,
  async (doc: Document, _win: Window, first: string, second: string) => {
    const rows = Array.from(doc.querySelectorAll<HTMLElement>(`${DEBUGGER_SELECTORS.fileTree} p`));
    for (const name of [first, second]) {
      rows.find((row) => row.textContent === name)?.click();
      doc.querySelector<HTMLElement>(DEBUGGER_SELECTORS.compile)?.click();
    }
  },
);

/** Supersedes compile_error.c with a valid program and the reverse, so a stale result never looks right. */
const supersedes = actions((): ActionTemplate[] => {
  const { compileErrorFile, validFileNames } = clickableTargets.current;
  if (compileErrorFile.length === 0) return [];
  return validFileNames.flatMap((name) => [
    supersedeCompile('compile_error.c', name),
    supersedeCompile(name, 'compile_error.c'),
  ]);
});

const files = clicksOn((t) => t.files);
const compile = clicksOn((t) => t.compile);

/** Exploring while no compile runs: open folders and files, compile, wait, theme, reload. */
const exploreActions = (compileWeight: number) =>
  weighted([
    [4, clicksOn((t) => t.closedFolders)],
    [1, clicksOn((t) => t.openFolders)],
    [6, files],
    [2, clicksOn((t) => t.compileErrorFile)],
    [compileWeight, compile],
    [3, supersedes],
    [3, waitOnce],
    [2, clicksOn((t) => t.theme)],
    [1, reload],
  ]);

/** With a program open Compile is likely; without one it only shows a toast, so it is rare. */
const withProgramActions = exploreActions(7);
const withoutProgramActions = exploreActions(1);

/** Files whose compile should end the other way, so a stale result would be noticed. */
const oppositeFiles: Record<ExpectedOutcome, ActionGenerator<ActionTemplate>> = {
  starts: clicksOn((t) => t.compileErrorFile),
  compileError: clicksOn((t) => t.validFiles),
};

/** Interrupting a compile with a file switch, another Compile or a reload, or just waiting. */
const interruptingActions = (watch: Compiling) =>
  weighted([
    [1, wait],
    [4, oppositeFiles[watch.program.expected]],
    [1, files],
    [1, reload],
    // Once another file is open, compiling it supersedes the running compile.
    [watch.fileSwitched ? 12 : 2, compile],
  ]);

/** The same, once another Compile may not interrupt it. */
const interruptingNoCompileActions = weighted([
  [1, wait],
  [2, files],
  [1, reload],
]);

/**
 * Actions take tens of milliseconds, faster than clang, so most compiles are
 * left alone until they settle: only every third compile may be interrupted,
 * and at most twice by Compile. Each Compile interruption raises both the
 * requestId and the count, so their difference names the first click.
 */
function compilingActions(watch: Compiling): ActionGenerator<ActionTemplate> {
  const { requestId, interruptions } = watch;
  if ((requestId - interruptions) % INTERRUPTIBLE_EVERY !== 0) return wait;
  return interruptions < MAX_COMPILE_INTERRUPTIONS
    ? interruptingActions(watch)
    : interruptingNoCompileActions;
}

/** The debugger action generator: tour, seeding and root folder first, then exploring. */
export const debuggerActions: ActionGenerator<ActionTemplate> = actions(() => {
  const targets = clickableTargets.current;
  if (targets.tourSkip.length > 0) return targets.tourSkip.map(toClick);
  if (!fileSystemSeededCell.current) return [seedFileSystem()];
  if (targets.rootFolder && !targets.rootFolder.expanded) {
    return targets.rootFolder.target ? [toClick(targets.rootFolder.target)] : ['Wait'];
  }
  const watch = compileWatchCell.current;
  if (watch.status === 'compiling') {
    return compilingActions(watch).generate();
  }
  return (openProgramCell.current ? withProgramActions : withoutProgramActions).generate();
});
