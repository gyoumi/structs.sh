// Guided Bombadil actions for the debugger's file manager (2c.1). After the
// tour, the spec's own small tree (written once) and the root folder, they
// click folder and file rows, create files and folders (typing names, then
// Create, a double-click on it, Cancel, Escape or a click outside), delete
// the open file or, with no file open since load, the selected folder, write
// programs into files, compile, reload, toggle the theme, and fill and free
// localStorage with work in between. At most about 9 rows stay visible, so
// all can be clicked. Gates for client bugs (docs/bombadil-findings.md):
// B14 nothing is deleted, compiled, edited or created at the dead path while
// a deleted file or folder is still selected, and Delete is never
// double-clicked; B16 nothing is created before a folder or file is
// selected; B17 no name holds '/', `root` (in root) or a name every object
// has; B18 nothing is typed with no file open.
import { actions, extract, getFingerprint, weighted, type ActionTemplate } from '@antithesishq/bombadil/browser';
import { reload } from '@antithesishq/bombadil/browser/defaults/actions';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { clickTarget, type ClickTarget } from '../visualiser/clickTarget.ts';
import { clickableTargets, clicksOn, theme, toClick } from './debuggerActions.ts';
import { debuggerCell } from './debuggerExtractor.ts';
import { doubleConfirm as doubleConfirmAction, fillStorage, freeStorage, seedFiles, writeProgram } from './filesCustom.ts';
import { filesCell, type FilesModel } from './filesExtractor.ts';
import { dialogButton, dialogOf, FILES_SELECTORS, isNameFocused, readRows, rowLabels } from './filesPage.ts';
import { isDeletedPath, isForbiddenName, literal, MAX_NAME_LENGTH, NAME_PIECES } from './filesNames.ts';
import { PROGRAM_NAMES, VALID_TEXTS } from './filesPrograms.ts';
import { createOutcome, nodeAt, openText, parentOf, visibleRows, type Dialog, type FilesWatch, type Path, type Row } from './filesWatch.ts';

type Loaded = Extract<FilesWatch, { status: 'loaded' }>;
type Seeded = Extract<FilesModel, { status: 'seeded' }>;

/** Rows visible before the spec stops adding: the pane shows about 10. */
const MAX_ROWS = 9;

type FilesTargets = {
  rows: { path: Path; kind: 'file' | 'folder'; target: ClickTarget }[];
  createFile: ClickTarget[];
  createFolder: ClickTarget[];
  delete: ClickTarget[];
  cancel: ClickTarget[];
  confirm: ClickTarget[];
  nameField: ClickTarget[];
  outside: ClickTarget[];
  nameFocused: boolean;
};

/** A point near the top-left corner, on the dialog's backdrop. */
const OUTSIDE = { x: 8, y: 8 };

export const filesTargets = extract((state): FilesTargets => {
  const { document: doc, window: win } = state;
  const targetsOf = (el: Element | null | undefined): ClickTarget[] => {
    const target = el ? clickTarget(doc, win, el) : null;
    return target ? [target] : [];
  };
  const pane = doc.querySelector(FILES_SELECTORS.tree);
  const labels = pane ? rowLabels(pane) : [];
  const rows = readRows(doc, win) ?? [];
  const dialog = dialogOf(doc);
  const outside = dialog ? doc.elementFromPoint(OUTSIDE.x, OUTSIDE.y) : null;
  const isOutside = outside?.closest('.MuiDialog-root') && !outside.closest(FILES_SELECTORS.dialog);
  return {
    rows: rows.length === labels.length ? rows.flatMap((row, i) => targetsOf(labels[i]).map((target) => ({ path: row.path, kind: row.kind, target }))) : [],
    createFile: targetsOf(doc.querySelector(FILES_SELECTORS.createFile)),
    createFolder: targetsOf(doc.querySelector(FILES_SELECTORS.createFolder)),
    delete: targetsOf(doc.querySelector(FILES_SELECTORS.delete)),
    cancel: targetsOf(dialog && dialogButton(dialog, 'Cancel')),
    confirm: targetsOf(dialog && (dialogButton(dialog, 'Create') ?? dialogButton(dialog, 'Delete'))),
    nameField: targetsOf(dialog?.querySelector(FILES_SELECTORS.nameField)),
    outside: outside && isOutside ? [{ fingerprint: getFingerprint(outside), point: OUTSIDE }] : [],
    nameFocused: isNameFocused(doc),
  };
});

export const clicks = (pick: (targets: FilesTargets) => ClickTarget[]) => actions(() => pick(filesTargets.current).map(toClick));

export const rowClicks = (pick: (row: FilesTargets['rows'][number]) => boolean) =>
  actions(() => filesTargets.current.rows.filter(pick).map((row) => toClick(row.target)));

const ESCAPE: ActionTemplate = { PressKey: { code: 27 } };
const BACKSPACE: ActionTemplate = { PressKey: { code: 8 } };
const ENTER: ActionTemplate = { PressKey: { code: 13 } };

const cancel = clicks((t) => t.cancel);
const confirm = clicks((t) => t.confirm);
const outside = clicks((t) => t.outside);
const escape = actions((): ActionTemplate[] => [ESCAPE]);
export const compile = clicksOn((t) => t.compile);

/** Create clicked twice 40ms apart, as a person's double-click (never Delete, B14). */
const doubleConfirm = actions(() => (filesTargets.current.confirm.length > 0 ? [doubleConfirmAction()] : []));

export const isCompilerLoading = (): boolean => {
  const page = debuggerCell.current;
  return page.kind === 'present' && page.compilerLoad.kind === 'loading';
};

/** The folder Create puts things in, or null. */
const createFolder = (watch: Loaded): Path | null =>
  watch.selection.status === 'folder' || watch.selection.status === 'file' || watch.selection.status === 'fileDeleted'
    ? watch.selection.folder
    : null;

/** Files shown elsewhere than in this folder. */
const filesElsewhere = (watch: Loaded, folder: Path): Row[] =>
  visibleRows(watch).filter((row) => row.kind === 'file' && parentOf(row.path) !== folder);

const textAt = (watch: Loaded, path: Path): string | null => {
  const node = nodeAt(watch.tree, path);
  return node?.kind === 'file' ? node.text : null;
};

/** The visible files in other folders with this file's name. */
const twinsOf = (watch: Loaded, path: Path): Path[] =>
  visibleRows(watch)
    .filter((row) => row.kind === 'file' && row.path !== path && row.name === nodeAt(watch.tree, path)?.name)
    .map((row) => row.path);

/** Files not open whose twin holds another text: opening one must never show the other. */
const twinPaths = (watch: Loaded): Path[] =>
  visibleRows(watch)
    .filter((row) => row.kind === 'file' && !row.open)
    .map((row) => row.path)
    .filter((path) => twinsOf(watch, path).some((twin) => textAt(watch, twin) !== textAt(watch, path)));

/** Typing a name, then Create (B14 and B17 gated), a double-click on it, Cancel, Escape or a click outside. */
export function createDialogActions(watch: Loaded, dialog: Extract<Dialog, { status: 'create' }>): ActionGenerator<ActionTemplate> {
  const folder = createFolder(watch) ?? '';
  const { name } = dialog;
  const focused = filesTargets.current.nameFocused;
  const deletedFile = watch.selection.status === 'fileDeleted' ? watch.selection.file : null;
  const pieces = NAME_PIECES.filter((piece) => (name + piece).length <= MAX_NAME_LENGTH && !isForbiddenName(name + piece, folder));
  const canConfirm = createOutcome(watch) !== 'blank' && !isForbiddenName(name, folder) && !isDeletedPath(deletedFile, folder, name);
  const typing = (names: readonly string[]) => actions((): ActionTemplate[] => names.map((piece) => ({ TypeText: { text: { Regexp: literal(piece) } } })));
  // Names already in the folder, so duplicates are refused now and then.
  const target = nodeAt(watch.tree, folder);
  const taken = target?.kind === 'folder' ? target.children.map((c) => c.name).filter((n) => !isForbiddenName(n, folder)) : [];
  // Creating a folder over one with items must not empty it.
  const filled = target?.kind === 'folder' ? target.children.filter((c) => c.kind === 'folder' && c.children.length > 0).map((c) => c.name) : [];
  // Names of files in other folders, so two files share one.
  const elsewhere = filesElsewhere(watch, folder).map((row) => row.name).filter((n) => !taken.includes(n));
  return weighted([
    [focused ? (name === '' ? 20 : 6) : 0, typing(pieces)],
    [focused && name === '' && taken.length > 0 ? 5 : 0, typing(taken)],
    [focused && name === '' && filled.length > 0 ? 8 : 0, typing(filled)],
    [focused && name === '' && elsewhere.length > 0 ? 10 : 0, typing(elsewhere)],
    [focused ? 0 : 10, clicks((t) => t.nameField)],
    [focused && name !== '' ? 4 : 0, actions(() => [BACKSPACE])],
    [focused ? 1 : 0, actions(() => [ENTER])],
    [canConfirm ? 16 : 0, confirm],
    [canConfirm ? 3 : 0, doubleConfirm],
    [3, cancel],
    [2, escape],
    [2, outside],
  ]);
}

/** Delete or Cancel, Escape or a click outside. Never a double-click on Delete (B14). */
export const deleteDialogActions = weighted([
  [8, confirm],
  [2, cancel],
  [1, escape],
  [1, outside],
]);

/** Collapsed folders holding a file with the open file's name. */
function twinFolders(watch: Loaded): Path[] {
  const { selection, expanded } = watch;
  if (selection.status !== 'file') return [];
  const name = nodeAt(watch.tree, selection.file)?.name;
  return visibleRows(watch)
    .map((row) => row.path)
    .filter((path) => {
      const node = nodeAt(watch.tree, path);
      return node?.kind === 'folder' && !expanded.includes(path) && node.children.some((c) => c.kind === 'file' && c.name === name);
    });
}

/** The texts of the open file's twins. */
const twinTexts = (watch: Loaded): (string | null)[] =>
  watch.selection.status === 'file' ? twinsOf(watch, watch.selection.file).map((path) => textAt(watch, path)) : [];

/** Writing a program neither the open file nor a twin of it holds, so showing the twin's text is noticed. */
export const programs = (watch: Loaded) =>
  actions(() => {
    const held = [openText(watch), ...twinTexts(watch)];
    return PROGRAM_NAMES.filter((_, i) => !held.includes(VALID_TEXTS[i])).map((name) => writeProgram(name));
  });

const storageToggle = (model: Seeded) => actions(() => [model.filled ? freeStorage() : fillStorage()]);

/** Delete with no file open removes the selected folder (root: nothing), so it is likely then. */
function deleteWeight(watch: Loaded, crowded: boolean): number {
  const { selection } = watch;
  if (selection.status === 'folder') return selection.folder === 'root' ? 1 : 12;
  if (selection.status === 'nothing') return 1;
  return crowded ? 10 : 4;
}

/** With no dialog open: rows, Create and Delete, programs, Compile, reload, storage and theme. */
function pageActions(watch: Loaded, model: Seeded): ActionGenerator<ActionTemplate> {
  const { selection, expanded } = watch;
  const tooMany = visibleRows(watch).length >= MAX_ROWS;
  const full = model.storage.status === 'full';
  const twins = twinPaths(watch);
  const openTwins = selection.status === 'file' ? twinsOf(watch, selection.file).filter((path) => twins.includes(path)) : [];
  const pending = model.compile.status === 'pending';
  // B16: not before a folder or file is selected. B14: not while a deleted folder is selected.
  const canCreate = createFolder(watch) !== null && !tooMany;
  // B14: not while a deleted file or folder is selected.
  const canDelete = selection.status !== 'fileDeleted' && selection.status !== 'folderDeleted';
  // B14 and B18: only into a file open and not deleted.
  const fileOpen = selection.status === 'file';
  // With no file open since load, Delete removes folders: stay a while.
  const folderMode = selection.status === 'folder';
  return weighted([
    [selection.status === 'nothing' ? 40 : folderMode ? 16 : 8, rowClicks((r) => r.kind === 'folder' && !expanded.includes(r.path))],
    [tooMany ? 8 : 2, rowClicks((r) => r.kind === 'folder' && expanded.includes(r.path))],
    [pending ? 1 : folderMode ? 3 : 10, rowClicks((r) => r.kind === 'file')],
    [twins.length > 0 && !pending ? 6 : 0, rowClicks((r) => twins.includes(r.path))],
    [twinFolders(watch).length > 0 && !pending ? 10 : 0, rowClicks((r) => twinFolders(watch).includes(r.path))],
    // Straight from one twin to the other.
    [openTwins.length > 0 && !pending ? 20 : 0, rowClicks((r) => openTwins.includes(r.path))],
    [canCreate ? (full ? 12 : 8) : 0, clicks((t) => t.createFile)],
    [canCreate ? 4 : 0, clicks((t) => t.createFolder)],
    [canDelete ? (pending ? 1 : deleteWeight(watch, tooMany || full)) : 0, clicks((t) => t.delete)],
    [fileOpen ? (twinTexts(watch).includes(openText(watch)) ? 16 : full ? 8 : 4) : 0, programs(watch)],
    [fileOpen && !pending && !isCompilerLoading() ? (VALID_TEXTS.includes(openText(watch) ?? '') ? 8 : 2) : 0, compile],
    [pending ? 1 : tooMany || full ? 4 : 2, reload],
    [full ? 3 : 1, storageToggle(model)],
    [1, theme],
  ]);
}

/** Tour, the spec's tree and a loaded model first; waits while a closed dialog fades. Null once done. */
export function setupActions(model: FilesModel): ActionTemplate[] | null {
  const { tourSkip } = clickableTargets.current;
  if (tourSkip.length > 0) return tourSkip.map(toClick);
  if (model.status === 'unseeded') return [seedFiles()];
  if (model.watch.status !== 'loaded') return ['Wait'];
  if (model.watch.dialog.status === 'closed' && model.dialog.status !== 'none') return ['Wait'];
  return null;
}

/** The file manager action generator. */
export const filesActions: ActionGenerator<ActionTemplate> = actions(() => {
  const model = filesCell.current;
  const setup = setupActions(model);
  if (setup !== null || model.status !== 'seeded' || model.watch.status !== 'loaded') return setup ?? ['Wait'];
  const watch = model.watch;
  const { dialog } = watch;
  switch (dialog.status) {
    case 'create':
      return createDialogActions(watch, dialog).generate();
    case 'delete':
      return deleteDialogActions.generate();
    case 'closed':
      return pageActions(watch, model).generate();
    default:
      return dialog satisfies never;
  }
});
