// The last Compile clicked on a valid program in the file manager spec
// (2c.1), as a pure reducer: it waits for the console's gcc line, until
// another Compile, file click, delete or reload overtakes it.
import type { ShellWatch } from './shellWatch.ts';

export type FileCompile =
  | { status: 'none' }
  | { status: 'pending'; id: number; name: string }
  | { status: 'started'; id: number; name: string }
  /** A gcc line showed, naming other files only. */
  | { status: 'misnamed'; id: number; name: string; shown: readonly string[] };

export type FileCompileEvent =
  /** `name`: the open file, or null when it holds no valid program. */
  | { type: 'clicked'; id: number; name: string | null }
  /** A file was clicked or something was deleted (B3, B14). */
  | { type: 'overtaken' }
  /** The files the console's gcc lines name. */
  | { type: 'consoleShown'; names: readonly string[] };

export const NO_COMPILE: FileCompile = { status: 'none' };

/** B64: the session alert can cover the phone toolbar between picking a target
 * and tapping it. Opening another file retires the file check before the shell starts. */
export function canClickFileToolbar(mobile: boolean, compile: FileCompile['status'], shell: ShellWatch['status']): boolean {
  return !mobile || (compile !== 'pending' && shell !== 'compiling');
}

function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(value)}`);
}

/** The compile after one event. Never mutates; returns the same object when nothing changes. */
export function transition(state: FileCompile, event: FileCompileEvent): FileCompile {
  switch (event.type) {
    case 'clicked':
      if (state.status !== 'none' && event.id <= state.id) return state;
      return event.name === null ? NO_COMPILE : { status: 'pending', id: event.id, name: event.name };
    case 'overtaken':
      return state.status === 'pending' ? NO_COMPILE : state;
    case 'consoleShown':
      if (state.status !== 'pending' || event.names.length === 0) return state;
      if (event.names.includes(state.name)) return { ...state, status: 'started' };
      return { ...state, status: 'misnamed', shown: event.names };
    default:
      return assertNever(event);
  }
}
