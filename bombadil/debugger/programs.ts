// The C programs the debugger spec opens: every e2e/programs/*.c (only
// compile_error.c fails to compile) and the examples the debugger is bundled
// with. The seeded file system holds both, as LocalStorageFS stores it.
import {
  INITIAL_LOCAL_STORAGE_FS,
  type IFileDirNode,
  type IFileFileNode,
} from '../../client/src/visualiser-debugger/Component/FileTree/FS/IFileSystem.ts';
import append from '../../e2e/programs/append.c' with { type: 'text' };
import bst from '../../e2e/programs/bst.c' with { type: 'text' };
import compileError from '../../e2e/programs/compile_error.c' with { type: 'text' };
import counter from '../../e2e/programs/counter.c' with { type: 'text' };
import deleteProgram from '../../e2e/programs/delete.c' with { type: 'text' };
import exprCalls from '../../e2e/programs/expr_calls.c' with { type: 'text' };
import functions from '../../e2e/programs/functions.c' with { type: 'text' };
import hello from '../../e2e/programs/hello.c' with { type: 'text' };
import linkedList from '../../e2e/programs/linked_list.c' with { type: 'text' };
import loopPrepend from '../../e2e/programs/loop_prepend.c' with { type: 'text' };
import sumInput from '../../e2e/programs/sum_input.c' with { type: 'text' };
import type { Program } from './compileWatch.ts';

/** The folder under root that holds the e2e programs. */
export const E2E_FOLDER = 'e2e';

const E2E_SOURCES: Record<string, string> = {
  'append.c': append,
  'bst.c': bst,
  'compile_error.c': compileError,
  'counter.c': counter,
  'delete.c': deleteProgram,
  'expr_calls.c': exprCalls,
  'functions.c': functions,
  'hello.c': hello,
  'linked_list.c': linkedList,
  'loop_prepend.c': loopPrepend,
  'sum_input.c': sumInput,
};

/** Every file in a folder, depth first. */
function filesIn(dir: IFileDirNode): IFileFileNode[] {
  return Object.values(dir.children).flatMap((child) =>
    child.type === 'file' ? [child] : filesIn(child),
  );
}

const e2eFiles: Record<string, IFileFileNode> = Object.fromEntries(
  Object.entries(E2E_SOURCES).map(([name, data]) => [
    name,
    { name, path: `root/${E2E_FOLDER}/${name}`, type: 'file', parentPath: `root/${E2E_FOLDER}`, data },
  ]),
);

/** The bundled examples plus an e2e folder with every e2e program. */
export const SEEDED_FILE_SYSTEM: IFileDirNode = {
  ...INITIAL_LOCAL_STORAGE_FS,
  children: {
    ...INITIAL_LOCAL_STORAGE_FS.children,
    [E2E_FOLDER]: {
      name: E2E_FOLDER,
      path: `root/${E2E_FOLDER}`,
      type: 'dir',
      parentPath: 'root',
      children: e2eFiles,
    },
  },
};

/** File names the e2e folder must hold for the file system to count as seeded. */
export const E2E_PROGRAM_NAMES: readonly string[] = Object.keys(E2E_SOURCES);

const PROGRAM_BY_SOURCE = new Map<string, Program>(
  filesIn(SEEDED_FILE_SYSTEM).map(({ name, data }): [string, Program] => [
    data,
    { name, expected: name === 'compile_error.c' ? 'compileError' : 'starts' },
  ]),
);

/** The program with this file name, or null for an unknown name. */
export function programNamed(name: string): Program | null {
  return Array.from(PROGRAM_BY_SOURCE.values()).find((program) => program.name === name) ?? null;
}

/** The program whose full source is `text`, or null for unknown text. */
export function programOfSource(text: string): Program | null {
  return PROGRAM_BY_SOURCE.get(text) ?? null;
}
