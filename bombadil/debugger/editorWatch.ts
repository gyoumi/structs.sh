// Which file is open in the debugger's editor, and how many of the spec's own
// edits can safely be undone, as a pure reducer. Undoing past them would undo
// the file load itself (B4 in docs/bombadil-findings.md).

export type EditorWatch = { status: 'noFile' } | { status: 'open'; name: string; undoable: number };

export type EditorEvent =
  | { type: 'fileOpened'; name: string }
  | { type: 'fileClosed' }
  | { type: 'edited' }
  // Typing may merge into an earlier undo group, so it never adds to the budget.
  | { type: 'typed' }
  | { type: 'undone' };

export const NO_FILE: EditorWatch = { status: 'noFile' };

function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(value)}`);
}

/** The watch after one event. Never mutates; returns the same object when nothing changes. */
export function transition(state: EditorWatch, event: EditorEvent): EditorWatch {
  switch (event.type) {
    case 'fileOpened':
      if (state.status === 'open' && state.name === event.name) return state;
      return { status: 'open', name: event.name, undoable: 0 };
    case 'fileClosed':
      return state.status === 'noFile' ? state : NO_FILE;
    case 'edited':
      return state.status === 'open' ? { ...state, undoable: state.undoable + 1 } : state;
    case 'undone':
      if (state.status !== 'open' || state.undoable === 0) return state;
      return { ...state, undoable: state.undoable - 1 };
    case 'typed':
      return state;
    default:
      return assertNever(event);
  }
}
