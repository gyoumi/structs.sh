// Bombadil extraction for the debugger's file manager (2c.1). It keeps the
// file manager model (filesWatch.ts), what storage holds while it is full,
// and the last Compile of a valid program, turning each action into events
// by where it clicked in the state before. Its module state resets on
// reload, as the page's does: the first state after a load starts the model
// from the stored tree. Self-contained: sessionCell keys files by bare name.
import { extract, type Action, type State } from '@antithesishq/bombadil/browser';
import { readDebugger } from './debuggerExtractor.ts';
import { parseSessionCommands } from './debuggerChecks.ts';
import { aceEditorOf, clickLabel, customActionOf, editorTextOf, textHash } from './editorExtractor.ts';
import {
  dialogProblem,
  readTree,
  rowsDifference,
  storedProblem,
  type ShownDialog,
  type StorageWatch,
} from './filesChecks.ts';
import {
  dialogButton,
  dialogOf,
  FILES_SELECTORS,
  FILLER_KEY,
  isInside,
  isNameFocused,
  readDialog,
  readRows,
  readStored,
  rectOf,
  SEEDED_KEY,
  type Rect,
  type TreeRow,
} from './filesPage.ts';
import { NO_COMPILE, transition as compileTransition, type FileCompile } from './filesCompile.ts';
import { FILES_ACTIONS, programText, VALID_TEXTS } from './filesPrograms.ts';
import { ROOMY, transition as storageTransition, type FilesStorage } from './filesStorage.ts';
import {
  createOutcome,
  EMPTY_TEXT,
  NO_FILES,
  nodeAt,
  openText,
  transition,
  visibleRows,
  type FilesEvent,
  type FilesWatch,
  type FolderNode,
} from './filesWatch.ts';

/** The same type with mutable arrays, as Bombadil's JSON cells need. */
type Writable<T> = T extends readonly (infer U)[] ? Writable<U>[] : T extends object ? { -readonly [K in keyof T]: Writable<T[K]> } : T;

type Model =
  /** `seedLost`: the spec's tree was just written, yet it is not there. */
  | { status: 'unseeded'; seedLost: boolean }
  | {
      status: 'seeded';
      watch: FilesWatch;
      storage: StorageWatch;
      compile: FileCompile;
      /** The first state after a load. */
      fresh: boolean;
      /** The filler is in localStorage. */
      filled: boolean;
      /** What this state's action did, for the trace. */
      did: string[];
      /** Each check's first difference, or null when right. */
      treeShown: string | null;
      treeStored: string | null;
      openFileShown: string | null;
      dialogShown: string | null;
      dialog: ShownDialog;
    };

export type FilesModel = Writable<Model>;

type Areas = {
  rows: TreeRow[];
  buttons: { label: 'createFile' | 'createFolder' | 'delete'; rect: Rect }[];
  dialog: { paper: Rect; buttons: { label: string; rect: Rect }[] } | null;
};

type Loaded = Extract<FilesWatch, { status: 'loaded' }>;

let watch: FilesWatch = NO_FILES;
let storage: FilesStorage = ROOMY;
let compile: FileCompile = NO_COMPILE;
let compiles = 0;
let areas: Areas | null = null;

const ESCAPE = 27;
const BACKSPACE = 8;
const TOOLBAR = ['createFile', 'createFolder', 'delete'] as const;

function readAreas(doc: Document, rows: TreeRow[]): Areas {
  const dialog = dialogOf(doc);
  return {
    rows,
    buttons: TOOLBAR.flatMap((label) => {
      const button = doc.querySelector(FILES_SELECTORS[label]);
      return button ? [{ label, rect: rectOf(button) }] : [];
    }),
    dialog: dialog && {
      paper: rectOf(dialog),
      buttons: ['Cancel', 'Create', 'Delete'].flatMap((label) => {
        const button = dialogButton(dialog, label);
        return button ? [{ label, rect: rectOf(button) }] : [];
      }),
    },
  };
}

const TOOLBAR_EVENTS: Record<Areas['buttons'][number]['label'], FilesEvent> = {
  createFile: { type: 'createClicked', what: 'file' },
  createFolder: { type: 'createClicked', what: 'folder' },
  delete: { type: 'deleteClicked' },
};

/** What a click at this point did, by the rectangles of the state before. A dialog takes every click. */
function clickEvents(point: { x: number; y: number }, before: Areas): FilesEvent[] {
  if (before.dialog) {
    if (!isInside(point, before.dialog.paper)) return [{ type: 'cancelled' }];
    const label = before.dialog.buttons.find((b) => isInside(point, b.rect))?.label;
    if (label === undefined) return [];
    return [{ type: label === 'Cancel' ? 'cancelled' : 'confirmed' }];
  }
  const button = before.buttons.find((b) => isInside(point, b.rect));
  if (button) return [TOOLBAR_EVENTS[button.label]];
  const row = before.rows.find((r) => r.clickable && isInside(point, r.rect));
  if (!row) return [];
  return [{ type: row.kind === 'file' ? 'fileClicked' : 'folderClicked', path: row.path }];
}

/** The file manager events the last action stands for. Keys count only while the name field has focus. */
function eventsOf(action: Action | null, doc: Document, before: Areas | null): FilesEvent[] {
  if (action === null || typeof action !== 'object') return [];
  if ('Click' in action) return before ? clickEvents(action.Click.point, before) : [];
  if ('TypeText' in action) return isNameFocused(doc) ? [{ type: 'typedName', text: String(action.TypeText.text) }] : [];
  if ('PressKey' in action) {
    const { code } = action.PressKey;
    if (code === ESCAPE) return before?.dialog ? [{ type: 'cancelled' }] : [];
    return code === BACKSPACE && isNameFocused(doc) ? [{ type: 'erasedName' }] : [];
  }
  const custom = customActionOf(action);
  switch (custom?.name) {
    case FILES_ACTIONS.writeProgram:
      return [{ type: 'edited', text: textHash(programText(String(custom.args[0]))) }];
    // The second click finds Create disabled, or the dialog closed.
    case FILES_ACTIONS.doubleConfirm:
      return [{ type: 'confirmed' }, { type: 'confirmed' }];
    default:
      return [];
  }
}

/** A word for what one event did, for the trace. */
function wordOf(before: Loaded, after: Loaded, event: FilesEvent): string | null {
  if (event.type === 'edited') return after === before ? null : 'edited';
  if (event.type !== 'confirmed' || after === before) return null;
  const { dialog, selection } = before;
  if (dialog.status === 'create') return after.tree === before.tree ? (createOutcome(before) === 'exists' ? 'refused' : 'createdNowhere') : `created ${dialog.what}`;
  if (after.tree === before.tree) return 'deleteDidNothing';
  if (selection.status !== 'folder') return 'deletedFile';
  const gone = nodeAt(before.tree, selection.folder);
  return gone?.kind === 'folder' && gone.children.length > 0 ? 'deletedFolderWithItems' : 'deletedFolder';
}

const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** Names clang reads as a folder, so such a file never compiles (B21). */
const FOLDER_NAMES: readonly string[] = ['.', '..'];

/** The open file's name when it holds a valid program and can compile, else null. */
function openValidFile(): string | null {
  const text = openText(watch);
  if (watch.status !== 'loaded' || watch.selection.status !== 'file' || text === null) return null;
  const name = baseName(watch.selection.file);
  return VALID_TEXTS.includes(text) && !FOLDER_NAMES.includes(name) ? name : null;
}

/** The compile after this state: a Compile click on a valid program, what overtook it, or its gcc line. */
function nextCompile(action: Action | null, overtaken: boolean, consoleLines: readonly string[]): FileCompile {
  if (clickLabel(action) === 'Compile') {
    compiles += 1;
    return compileTransition(compile, { type: 'clicked', id: compiles, name: openValidFile() });
  }
  const next = overtaken ? compileTransition(compile, { type: 'overtaken' }) : compile;
  return compileTransition(next, { type: 'consoleShown', names: parseSessionCommands(consoleLines) });
}

/** Applies this state's action to the model; returns what it did. */
function follow(state: State, stored: FolderNode | null): string[] {
  const events = eventsOf(state.lastAction, state.document, areas);
  const did: string[] = [];
  let overtaken = false;
  for (const event of events) {
    const before = watch as Loaded;
    watch = transition(watch, event);
    const after = watch as Loaded;
    const word = wordOf(before, after, event);
    if (word) did.push(word);
    storage = storageTransition(storage, { type: 'worked', event, before, after, stored });
    overtaken ||= event.type === 'fileClicked' || (event.type === 'confirmed' && before.dialog.status === 'delete');
  }
  const page = readDebugger(state.document);
  const compileBefore = compile;
  compile = nextCompile(state.lastAction, overtaken, page.kind === 'present' ? page.consoleLines : []);
  if (compile.status === 'started' && compileBefore.status === 'pending') did.push('compileStarted');
  const custom = customActionOf(state.lastAction)?.name;
  if (custom === FILES_ACTIONS.fillStorage) storage = storageTransition(storage, { type: 'filled', tree: (watch as Loaded).tree });
  if (custom === FILES_ACTIONS.freeStorage) storage = storageTransition(storage, { type: 'freed' });
  if (custom === FILES_ACTIONS.fillStorage || custom === FILES_ACTIONS.freeStorage) did.push(custom);
  return did;
}

function editorProblem(doc: Document): string | null {
  if (watch.status !== 'loaded') return null;
  if (!aceEditorOf(doc)) return readDebugger(doc).kind === 'present' ? 'editor: expected on the page, missing' : null;
  const { selection } = watch;
  // B14: the deleted file's text stays in the editor.
  if (selection.status === 'fileDeleted') return null;
  const expected = openText(watch) ?? EMPTY_TEXT;
  const shown = textHash(editorTextOf(doc));
  const what = selection.status === 'file' ? `open file ${selection.file}` : `no file open (${selection.status})`;
  return shown === expected ? null : `editor, ${what}: expected text ${expected}, shown ${shown}`;
}

/** The first difference in the rows shown. A pane missing from a rendered page is one. */
function rowsProblem(doc: Document, loaded: Loaded, rows: TreeRow[] | null): string | null {
  if (rows) return rowsDifference(visibleRows(loaded), rows);
  return readDebugger(doc).kind === 'present' ? 'file tree: expected on the page, missing' : null;
}

function nextModel(state: State): Model {
  const { document: doc, window: win } = state;
  // Once the tree is loaded, storage losing it is a problem (treeStored), not a page to seed again.
  if (watch.status === 'unloaded' && win.localStorage.getItem(SEEDED_KEY) === null) {
    return { status: 'unseeded', seedLost: customActionOf(state.lastAction)?.name === FILES_ACTIONS.seed };
  }
  const raw = readStored(win);
  const read = 'value' in raw ? readTree(raw.value, textHash) : raw;
  const stored = 'tree' in read ? read.tree : null;
  const fresh = watch.status === 'unloaded';
  let did: string[] = [];
  if (fresh && stored) {
    watch = transition(watch, { type: 'loaded', tree: stored });
    const full = win.localStorage.getItem(FILLER_KEY) !== null;
    storage = full ? { status: 'full', lastStored: stored } : ROOMY;
    did = ['loaded'];
  } else if (!fresh) {
    did = follow(state, stored);
  }
  const rows = readRows(doc, win);
  areas = readAreas(doc, rows ?? []);
  const dialog = readDialog(doc);
  const storageWatch: StorageWatch = storage.status === 'roomy' ? storage : { status: 'full', lastStored: storage.lastStored };
  const loaded = watch.status === 'loaded' ? watch : null;
  return {
    status: 'seeded',
    watch,
    storage: storageWatch,
    compile,
    fresh,
    filled: win.localStorage.getItem(FILLER_KEY) !== null,
    did,
    treeShown: loaded && rowsProblem(doc, loaded, rows),
    treeStored: 'problem' in read ? read.problem : loaded && stored ? storedProblem(storageWatch, loaded.tree, stored) : null,
    openFileShown: editorProblem(doc),
    dialogShown: loaded ? dialogProblem(loaded.dialog, dialog) : null,
    dialog,
  };
}

/** The file manager model and what the page shows against it. */
export const filesCell = extract((state): FilesModel => nextModel(state) as FilesModel);
