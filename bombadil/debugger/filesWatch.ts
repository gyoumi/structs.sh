// The debugger's file manager as a pure reducer: the tree, which folders are
// expanded, what is selected (the open file and the folder Create puts
// things in) and the dialog open, from the clicks and keys the spec sends.
import { childPath, isAtOrBelow, nodeAt, parentOf, withFolder, withoutNode } from './filesTree.ts';

export { nodeAt, parentOf };

/** Names joined by '/', from 'root'. */
export type Path = string;
/** `text`: any string; the live wiring passes textHash values. */
export type FileNode = { kind: 'file'; name: string; text: string };
/** `children` in stored order. */
export type FolderNode = { kind: 'folder'; name: string; children: readonly TreeNode[] };
export type TreeNode = FileNode | FolderNode;

/**
 * `folder`: where Create goes, and what Delete targets unless `status === 'file'`.
 * `file`: that file is open in Ace and is what Delete targets.
 * `fileWithFolderSelected`: a file stays open while a folder was clicked since
 * (or reset to `root` after deleting another folder), so Delete targets `folder`.
 */
export type Selection =
  | { status: 'folder'; folder: Path }
  | { status: 'file'; file: Path; folder: Path }
  | { status: 'fileWithFolderSelected'; file: Path; folder: Path };

export type DeleteTarget =
  | { kind: 'root' }
  | { kind: 'missing' }
  | { kind: 'file'; path: Path; name: string }
  | { kind: 'folder'; path: Path; name: string };

export type Dialog =
  | { status: 'closed' }
  | { status: 'create'; what: 'file' | 'folder'; name: string }
  | { status: 'delete'; target: DeleteTarget };

export type FilesWatch =
  | { status: 'unloaded' }
  | { status: 'loaded'; tree: FolderNode; expanded: readonly Path[]; selection: Selection; dialog: Dialog };

type Loaded = Extract<FilesWatch, { status: 'loaded' }>;

/**
 * `loaded`: a fresh page (collapsed, nothing selected, dialog closed).
 * `typedName` appends; `erasedName` (Backspace) drops the last code point.
 * `cancelled`: Cancel, Escape or a click outside; `confirmed`: the dialog's
 * Create or Delete button. `edited`: the open file's whole text replaced.
 * `shellRan` applies with a dialog open too.
 */
export type FilesEvent =
  | { type: 'loaded'; tree: FolderNode }
  | { type: 'folderClicked'; path: Path }
  | { type: 'fileClicked'; path: Path }
  | { type: 'createClicked'; what: 'file' | 'folder' }
  | { type: 'deleteClicked' }
  | { type: 'typedName'; text: string }
  | { type: 'erasedName' }
  | { type: 'cancelled' }
  | { type: 'confirmed' }
  | { type: 'edited'; text: string }
  /** A console command replaced the tree; `removed`: the file rm took away (2c.2). */
  | { type: 'shellRan'; tree: FolderNode; removed: Path | null };

export const NO_FILES: FilesWatch = { status: 'unloaded' };

/** A new file's text: textHash('') from editorExtractor.ts, which cannot load in Node. */
export const EMPTY_TEXT = '0:811c9dc5';

const CLOSED: Dialog = { status: 'closed' };
const ROOT_SELECTED: Selection = { status: 'folder', folder: 'root' };

function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(value)}`);
}

/** The folder Create would use. */
export const createFolder = (selection: Selection): Path => selection.folder;

/** The file open in Ace, or null. */
export function openFile(selection: Selection): Path | null {
  switch (selection.status) {
    case 'folder': return null;
    case 'file':
    case 'fileWithFolderSelected': return selection.file;
    default: return assertNever(selection);
  }
}

/** The folder targeted by Delete, or null when a file is targeted. */
export function selectedFolder(selection: Selection): Path | null {
  switch (selection.status) {
    case 'file': return null;
    case 'folder':
    case 'fileWithFolderSelected': return selection.folder;
    default: return assertNever(selection);
  }
}

export type CreateOutcome = 'creates' | 'exists' | 'blank' | 'nowhere';

/** What the create dialog's Create button would do, or null when no create dialog is open. */
export function createOutcome(state: FilesWatch): CreateOutcome | null {
  if (state.status !== 'loaded' || state.dialog.status !== 'create') return null;
  const { name } = state.dialog;
  if (name.trim() === '') return 'blank';
  const folder = nodeAt(state.tree, createFolder(state.selection));
  if (folder?.kind !== 'folder') return 'nowhere';
  return folder.children.some((c) => c.name === name) ? 'exists' : 'creates';
}

/** Selecting a folder (on expand or collapse): an open file stays open, while Delete targets the folder. */
function selectFolder(selection: Selection, folder: Path): Selection {
  switch (selection.status) {
    case 'folder': return { status: 'folder', folder };
    case 'file':
    case 'fileWithFolderSelected': return { status: 'fileWithFolderSelected', file: selection.file, folder };
    default: return assertNever(selection);
  }
}

function resolveDeleteTarget(tree: FolderNode, selection: Selection): DeleteTarget {
  switch (selection.status) {
    case 'file': {
      const node = nodeAt(tree, selection.file);
      return node?.kind === 'file' ? { kind: 'file', path: selection.file, name: node.name } : { kind: 'missing' };
    }
    case 'folder':
    case 'fileWithFolderSelected': {
      if (parentOf(selection.folder) === null) return { kind: 'root' };
      const node = nodeAt(tree, selection.folder);
      return node?.kind === 'folder' ? { kind: 'folder', path: selection.folder, name: node.name } : { kind: 'missing' };
    }
    default:
      return assertNever(selection);
  }
}

function onFolderClicked(state: Loaded, path: Path): Loaded {
  if (nodeAt(state.tree, path)?.kind !== 'folder') return state;
  const expanded = state.expanded.includes(path)
    ? state.expanded.filter((p) => !isAtOrBelow(p, path))
    : [...state.expanded, path];
  return { ...state, expanded, selection: selectFolder(state.selection, path) };
}

function onFileClicked(state: Loaded, path: Path): Loaded {
  const folder = parentOf(path);
  if (folder === null || nodeAt(state.tree, path)?.kind !== 'file') return state;
  const { selection } = state;
  if (selection.status === 'file' && selection.file === path && selection.folder === folder) return state;
  return { ...state, selection: { status: 'file', file: path, folder } };
}

function onCreate(state: Loaded, dialog: Extract<Dialog, { status: 'create' }>): Loaded {
  const outcome = createOutcome(state);
  if (outcome === 'blank') return state;
  if (outcome !== 'creates') return { ...state, dialog: CLOSED };
  const folderPath = createFolder(state.selection);
  const node: TreeNode =
    dialog.what === 'file' ? { kind: 'file', name: dialog.name, text: EMPTY_TEXT } : { kind: 'folder', name: dialog.name, children: [] };
  const tree = withFolder(state.tree, folderPath, (folder) => ({ ...folder, children: [...folder.children, node] }));
  return { ...state, tree, dialog: CLOSED };
}

function onDelete(state: Loaded, target: DeleteTarget): Loaded {
  switch (target.kind) {
    case 'root':
      return { ...state, dialog: CLOSED };
    case 'missing':
      return state;
    case 'file':
      return { ...state, tree: withoutNode(state.tree, target.path), selection: ROOT_SELECTED, dialog: CLOSED };
    case 'folder': {
      const open = openFile(state.selection);
      const selection: Selection =
        open !== null && !isAtOrBelow(open, target.path)
          ? { status: 'fileWithFolderSelected', file: open, folder: 'root' }
          : ROOT_SELECTED;
      return {
        ...state,
        tree: withoutNode(state.tree, target.path),
        expanded: state.expanded.filter((p) => !isAtOrBelow(p, target.path)),
        selection,
        dialog: CLOSED,
      };
    }
    default:
      return assertNever(target);
  }
}

function onConfirmed(state: Loaded): Loaded {
  const { dialog } = state;
  switch (dialog.status) {
    case 'closed': return state;
    case 'create': return onCreate(state, dialog);
    case 'delete': return onDelete(state, dialog.target);
    default: return assertNever(dialog);
  }
}

/** The name typed so far changed by `change`; ignored outside a create dialog. */
function withName(state: Loaded, change: (name: string) => string): Loaded {
  if (state.dialog.status !== 'create') return state;
  const name = change(state.dialog.name);
  return name === state.dialog.name ? state : { ...state, dialog: { ...state.dialog, name } };
}

function onEdited(state: Loaded, text: string): Loaded {
  const open = openFile(state.selection);
  if (open === null) return state;
  const file = nodeAt(state.tree, open);
  if (file?.kind !== 'file' || file.text === text) return state;
  const tree = withFolder(state.tree, parentOf(open) ?? '', (folder) => ({
    ...folder,
    children: folder.children.map((c) => (c === file ? { ...file, text } : c)),
  }));
  return { ...state, tree };
}

/** rm of the open file clears selection back to root, as Delete does. */
function onShellRan(state: Loaded, tree: FolderNode, removed: Path | null): Loaded {
  if (tree === state.tree) return state;
  const deleted = openFile(state.selection) === removed && removed !== null;
  return { ...state, tree, selection: deleted ? ROOT_SELECTED : state.selection };
}

const fresh = (tree: FolderNode): Loaded => ({ status: 'loaded', tree, expanded: [], selection: ROOT_SELECTED, dialog: CLOSED });

/** Events a modal dialog blocks. */
const PAGE_EVENTS: readonly FilesEvent['type'][] = ['folderClicked', 'fileClicked', 'createClicked', 'deleteClicked', 'edited'];

function onLoaded(state: Loaded, event: Exclude<FilesEvent, { type: 'loaded' }>): Loaded {
  if (PAGE_EVENTS.includes(event.type) && state.dialog.status !== 'closed') return state;
  switch (event.type) {
    case 'folderClicked': return onFolderClicked(state, event.path);
    case 'fileClicked': return onFileClicked(state, event.path);
    case 'createClicked': return { ...state, dialog: { status: 'create', what: event.what, name: '' } };
    case 'deleteClicked': return { ...state, dialog: { status: 'delete', target: resolveDeleteTarget(state.tree, state.selection) } };
    case 'typedName': return withName(state, (name) => name + event.text);
    case 'erasedName': return withName(state, (name) => Array.from(name).slice(0, -1).join(''));
    case 'cancelled': return state.dialog.status === 'closed' ? state : { ...state, dialog: CLOSED };
    case 'confirmed': return onConfirmed(state);
    case 'edited': return onEdited(state, event.text);
    case 'shellRan': return onShellRan(state, event.tree, event.removed);
    default: return assertNever(event);
  }
}

/** The watch after one event. Never mutates; returns the same object when nothing changes. */
export function transition(state: FilesWatch, event: FilesEvent): FilesWatch {
  if (event.type === 'loaded') return fresh(event.tree);
  switch (state.status) {
    case 'unloaded': return state;
    case 'loaded': return onLoaded(state, event);
    default: return assertNever(state);
  }
}

/** The open file's text, or null unless a file is open (not deleted). */
export function openText(state: FilesWatch): string | null {
  if (state.status !== 'loaded') return null;
  const open = openFile(state.selection);
  if (open === null) return null;
  const file = nodeAt(state.tree, open);
  return file?.kind === 'file' ? file.text : null;
}

export type Row = { path: Path; name: string; kind: 'file' | 'folder'; depth: number; open: boolean };

/** The rows the tree pane shows, top to bottom. */
export function visibleRows(state: FilesWatch): readonly Row[] {
  if (state.status === 'unloaded') return [];
  const { selection, expanded } = state;
  const highlighted = openFile(selection);
  const rows: Row[] = [];
  const visit = (node: TreeNode, path: Path, depth: number) => {
    rows.push({ path, name: node.name, kind: node.kind, depth, open: node.kind === 'file' && path === highlighted });
    if (node.kind === 'folder' && expanded.includes(path)) {
      for (const child of node.children) visit(child, childPath(path, child.name), depth + 1);
    }
  };
  visit(state.tree, state.tree.name, 0);
  return rows;
}
