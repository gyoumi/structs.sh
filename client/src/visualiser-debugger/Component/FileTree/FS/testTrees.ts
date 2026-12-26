// Test helpers: build stored file trees and read back what `localStorage` holds.
import type { IFileDirNode, IFileFileNode } from './IFileSystem';

/** A string is a file holding that text; an object is a folder. */
export type TreeSpec = { [name: string]: string | TreeSpec };

export const buildTree = (spec: TreeSpec, name = 'root', parentPath?: string): IFileDirNode => {
  const path = parentPath === undefined ? name : `${parentPath}/${name}`;
  const children: IFileDirNode['children'] = {};
  Object.entries(spec).forEach(([childName, child]) => {
    if (typeof child === 'string') {
      const file: IFileFileNode = {
        name: childName,
        path: `${path}/${childName}`,
        type: 'file',
        data: child,
        parentPath: path,
      };
      children[childName] = file;
    } else {
      children[childName] = buildTree(child, childName, path);
    }
  });
  return { name, path, type: 'dir', parentPath, children };
};

/** Stores `root` as is, as an older version may have saved it. */
export const seedStoredRoot = (root: IFileDirNode) => {
  localStorage.setItem('fileSystem', JSON.stringify(root));
};

export const seedStorage = (spec: TreeSpec) => seedStoredRoot(buildTree(spec));

export const storedTree = (): IFileDirNode => {
  const raw = localStorage.getItem('fileSystem');
  if (raw === null) throw new Error('localStorage holds no fileSystem');
  return JSON.parse(raw);
};

/** Where each item sits in the tree, by key: files as `root/a.c`, folders as `root/work/`. */
export const itemsIn = (dir: IFileDirNode, at = 'root'): string[] =>
  Object.entries(dir.children).flatMap(([key, child]) =>
    child.type === 'dir' ? [`${at}/${key}/`, ...itemsIn(child, `${at}/${key}`)] : [`${at}/${key}`]
  );

export const storedItems = () => itemsIn(storedTree());

/** Where `node` sits in the tree under `root` (`root`, `root/a.c`), `nothing`, or `something outside the tree`. */
export const locate = (root: IFileDirNode, node: unknown): string => {
  if (node === undefined) return 'nothing';
  if (node === root) return 'root';
  const search = (dir: IFileDirNode, at: string): string | undefined => {
    let found: string | undefined;
    Object.entries(dir.children).some(([key, child]) => {
      if (child === node) found = `${at}/${key}`;
      else if (child.type === 'dir') found = search(child, `${at}/${key}`);
      return found !== undefined;
    });
    return found;
  };
  return search(root, 'root') ?? `something outside the tree (${typeof node})`;
};

/**
 * Resolves once the current task and its microtasks are done. Edits may be saved in a microtask, so read
 * `localStorage` only after awaiting this (inside `act` when React may re-render).
 */
export const endOfTask = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
