// What localStorage holds of the file tree while it is full, as a pure
// reducer (2c.1). A save fits only when it is no longer than what is stored,
// so the stored tree may lag behind the page's.
import { treeDifference } from './filesChecks.ts';
import { EMPTY_TEXT, openText, transition as filesTransition, type FilesEvent, type FilesWatch, type FolderNode } from './filesWatch.ts';

type Loaded = Extract<FilesWatch, { status: 'loaded' }>;

/** `freed`: the filler is gone, until the next save stores everything. */
export type FilesStorage =
  | { status: 'roomy' }
  | { status: 'full'; lastStored: FolderNode }
  | { status: 'freed'; lastStored: FolderNode };

export type StorageEvent =
  | { type: 'filled'; tree: FolderNode }
  | { type: 'freed' }
  /** One file manager event, and the tree now stored (null when unreadable). */
  | { type: 'worked'; event: FilesEvent; before: Loaded; after: Loaded; stored: FolderNode | null };

export const ROOMY: FilesStorage = { status: 'roomy' };

function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(value)}`);
}

/**
 * The trees the page saves for one event, in order. A refused create and a
 * delete that does nothing save the same tree; a console command saves its
 * tree. Writing a program replaces the
 * selected text, which Ace sends as two changes: the file emptied, then the
 * program.
 */
export function savedTrees(event: FilesEvent, before: Loaded, after: Loaded): FolderNode[] {
  if (after === before) return [];
  if (event.type === 'confirmed' || event.type === 'shellRan') return [after.tree];
  if (event.type !== 'edited') return [];
  const emptied = filesTransition(before, { type: 'edited', text: EMPTY_TEXT });
  if (openText(before) === EMPTY_TEXT || emptied.status !== 'loaded') return [after.tree];
  return [emptied.tree, after.tree];
}

/**
 * While full, a delete with nothing unsaved is shorter, so it must be stored;
 * otherwise the stored tree is followed when it is one the page saved.
 */
function afterWork(state: Extract<FilesStorage, { status: 'full' }>, event: Extract<StorageEvent, { type: 'worked' }>): FilesStorage {
  const { before, after, stored } = event;
  const saved = savedTrees(event.event, before, after);
  const isDelete = event.event.type === 'confirmed' && before.dialog.status === 'delete' && after.tree !== before.tree;
  if (isDelete && treeDifference(state.lastStored, before.tree) === null) return { ...state, lastStored: after.tree };
  const fitted = stored && saved.findLast((tree) => treeDifference(tree, stored) === null);
  return fitted ? { ...state, lastStored: fitted } : state;
}

/** The storage after one event. Never mutates; returns the same object when nothing changes. */
export function transition(state: FilesStorage, event: StorageEvent): FilesStorage {
  switch (event.type) {
    case 'filled':
      if (state.status === 'full') return state;
      return { status: 'full', lastStored: state.status === 'freed' ? state.lastStored : event.tree };
    case 'freed':
      return state.status === 'full' ? { ...state, status: 'freed' } : state;
    case 'worked':
      if (state.status === 'full') return afterWork(state, event);
      if (state.status === 'freed' && savedTrees(event.event, event.before, event.after).length > 0) return ROOMY;
      return state;
    default:
      return assertNever(event);
  }
}
