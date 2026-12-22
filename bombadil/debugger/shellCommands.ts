// The lines the console spec (2c.2) types at the prompt, built from the
// model, and the lines it never enters because the page gets them wrong
// (docs/bombadil-findings.md). The gates live here, in the generator only;
// shellRun.ts says what is right. Pure.
import { childPath, nodeAt } from './filesTree.ts';
import { isDeletedPath, isForbiddenName, NAME_PIECES } from './filesNames.ts';
import { EMPTY_TEXT, type FolderNode, type Path, type TreeNode } from './filesWatch.ts';
import { isAlive, runLine } from './shellRun.ts';

/** The verbs the page recognises by their first letters, in the order it tries them (B23). */
const PAGE_VERBS = ['ls', 'mkdir', 'cd', 'touch', 'rm'] as const;

/** Whether every part but the last is a folder that exists, walking from cwd, and no part is empty, `.` or `..` (B22). */
function throughFolders(tree: FolderNode, cwd: Path, arg: string): boolean {
  const parts = arg.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) return false;
  let path = cwd;
  for (const part of parts.slice(0, -1)) {
    path = childPath(path, part);
    if (nodeAt(tree, path)?.kind !== 'folder') return false;
  }
  return true;
}

/** The node the page finds for a path: parts that do not exist are skipped (B22). */
function foundByPage(tree: FolderNode, cwd: Path, arg: string): TreeNode | null {
  return arg.split('/').reduce<TreeNode | null>((node, part) => {
    const child = node?.kind === 'folder' ? node.children.find((c) => c.name === part) : undefined;
    return child ?? node;
  }, nodeAt(tree, cwd));
}

/** Whether `cd` on a missing path names it a file, as skipping its missing parts leads to one (B22). */
const misnamedByCd = (tree: FolderNode, cwd: Path, arg: string): boolean =>
  foundByPage(tree, cwd, arg)?.kind === 'file' && nodeAt(tree, arg.split('/').reduce(childPath, cwd))?.kind !== 'file';

/** Whether a line does anything at all in the model. */
const doesSomething = (tree: FolderNode, cwd: Path, line: string): boolean => {
  const result = runLine(tree, cwd, line);
  return result.tree !== tree || result.cwd !== cwd || result.output !== '' || result.clears;
};

/**
 * Whether the page gets this line wrong, so the spec never enters it.
 * `deletedFile`: the deleted file still selected (B14), or null.
 */
export function isGated(tree: FolderNode, cwd: Path, line: string, deletedFile: Path | null): boolean {
  const trimmed = line.trim();
  // B14: a working folder deleted in the pane stays the console's.
  if (!isAlive(tree, cwd)) return trimmed !== 'pwd' && trimmed !== 'cd root';
  // B28: the page does not trim the start of the line, so a command after a space does nothing.
  if (line.trimStart() !== line && doesSomething(tree, cwd, line)) return true;
  if (trimmed === 'clear' || trimmed === 'pwd') return false;
  const verb = PAGE_VERBS.find((v) => trimmed.startsWith(v));
  if (verb === undefined) return false;
  // B23: any line starting with a verb is that verb, and what follows `verb ` is taken literally.
  if (verb === 'ls') return trimmed !== 'ls';
  const arg = trimmed.slice(verb.length + 1);
  if (!trimmed.startsWith(`${verb} `) || arg === '' || arg.trimStart() !== arg) return true;
  switch (verb) {
    case 'mkdir':
      // B24: created all the same; B17: names that break the tree; B14: the deleted open file's path.
      return arg.includes('/') || isForbiddenName(arg, cwd) || isDeletedPath(deletedFile, cwd, arg);
    case 'touch':
      return !arg.includes('/') && arg.split(/\s+/).some((name) => isForbiddenName(name, cwd) || isDeletedPath(deletedFile, cwd, name));
    case 'rm':
      // B22: a missing part is skipped, so another file goes.
      return !throughFolders(tree, cwd, arg);
    case 'cd':
      // B26: slashes are kept as typed.
      return arg.split('/').includes('') || (arg !== '..' && arg !== 'root' && misnamedByCd(tree, cwd, arg));
    default:
      return verb satisfies never;
  }
}

export type CommandKind =
  | 'mkdir'
  | 'mkdirTaken'
  | 'touch'
  | 'touchTwo'
  | 'touchTaken'
  /** A `/` in the name: refused with a message. */
  | 'touchSlash'
  /** An existing file that holds text, which touch must keep. */
  | 'touchFilled'
  | 'rm'
  | 'rmInFolder'
  | 'rmOpenFile'
  | 'rmFolder'
  | 'rmMissing'
  | 'cd'
  /** Two folders or more below root, so `cd ..` does not end in root. */
  | 'cdDeep'
  | 'cdUp'
  | 'cdRoot'
  | 'cdFile'
  | 'cdMissing'
  | 'ls'
  | 'pwd'
  | 'clear'
  | 'unknown'
  | 'blank';

const UNKNOWN = ['foo', 'cat hello.c', 'CD work'];
const MISSING = ['nope.c', 'ghost'];
/** Folders below cwd this deep are named in paths. */
const MAX_DEPTH = 2;

/** Every item below `folder` (at `path`) up to MAX_DEPTH, with its path relative to it. */
function itemsBelow(folder: FolderNode, depth = 1, prefix = ''): { relative: string; node: TreeNode }[] {
  return folder.children.flatMap((node) => {
    const relative = prefix + node.name;
    const below = node.kind === 'folder' && depth < MAX_DEPTH ? itemsBelow(node, depth + 1, `${relative}/`) : [];
    return [{ relative, node }, ...below];
  });
}

/** A plain name: no spaces around it, so the line holds it as it is. */
const isPlain = (name: string): boolean => name !== '' && name.trim() === name;

/**
 * The lines worth typing, by what they should do, none of them gated.
 * `openFile`: the file open in the pane (not deleted), or null.
 */
export function shellCommands(tree: FolderNode, cwd: Path, openFile: Path | null, deletedFile: Path | null): Record<CommandKind, string[]> {
  const folder = nodeAt(tree, cwd);
  const items = folder?.kind === 'folder' ? itemsBelow(folder) : [];
  const here = items.filter((item) => !item.relative.includes('/'));
  const taken = here.map((item) => item.node.name).filter(isPlain);
  const filled = here.filter(({ node }) => node.kind === 'file' && node.text !== EMPTY_TEXT).map(({ node }) => node.name);
  const fresh = NAME_PIECES.filter((name) => isPlain(name) && !taken.includes(name));
  const single = fresh.filter((name) => !/\s/.test(name));
  const files = items.filter((item) => item.node.kind === 'file' && item.relative.split('/').every(isPlain)).map((item) => item.relative);
  const folders = items.filter((item) => item.node.kind === 'folder' && item.relative.split('/').every(isPlain)).map((item) => item.relative);
  const open = openFile?.startsWith(`${cwd}/`) ? openFile.slice(cwd.length + 1) : null;
  const isDeep = (path: string): boolean => cwd !== 'root' || path.includes('/');
  const ok = (lines: string[]): string[] => lines.filter((line) => !isGated(tree, cwd, line, deletedFile));
  return {
    mkdir: ok(fresh.map((name) => `mkdir ${name}`)),
    mkdirTaken: ok(taken.map((name) => `mkdir ${name}`)),
    touch: ok(single.map((name) => `touch ${name}`)),
    touchTwo: ok([...fresh.filter((name) => /\s/.test(name)), ...single.slice(1).map((name, i) => `${single[i]} ${name}`)].map((names) => `touch ${names}`)),
    touchTaken: ok(taken.filter((name) => !/\s/.test(name)).map((name) => `touch ${name}`)),
    touchSlash: ok(single.slice(0, 1).map((name) => `touch ${MISSING[1]}/${name}`)),
    touchFilled: ok(filled.filter((name) => isPlain(name) && !/\s/.test(name)).map((name) => `touch ${name}`)),
    rm: ok(files.filter((path) => !path.includes('/')).map((path) => `rm ${path}`)),
    rmInFolder: ok(files.filter((path) => path.includes('/')).map((path) => `rm ${path}`)),
    rmOpenFile: ok(open !== null && files.includes(open) ? [`rm ${open}`] : []),
    rmFolder: ok(folders.map((path) => `rm ${path}`)),
    rmMissing: ok([...MISSING, ...folders.map((path) => `${path}/${MISSING[0]}`)].map((path) => `rm ${path}`)),
    cd: ok(folders.filter((path) => !isDeep(path)).map((path) => `cd ${path}`)),
    cdDeep: ok(folders.filter(isDeep).map((path) => `cd ${path}`)),
    cdUp: ok(['cd ..']),
    cdRoot: ok(['cd root']),
    cdFile: ok(files.map((path) => `cd ${path}`)),
    cdMissing: ok([...MISSING, ...folders.flatMap((path) => [`${path}/${MISSING[1]}`, `../${path}`])].map((path) => `cd ${path}`)),
    ls: ok(['ls']),
    pwd: ok(['pwd']),
    clear: ok(['clear']),
    unknown: ok(UNKNOWN),
    blank: ok(['', '   ']),
  };
}
