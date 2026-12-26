import { IFileDirNode, IFileFileNode, IFileSystem, INITIAL_LOCAL_STORAGE_FS } from './IFileSystem';
import { useSaveStatusStore } from '../../../Store/saveStatusStore';

/**
 * Makes every item in the tree reachable by its path. Older versions stored wrong `path` and `parentPath` fields,
 * and allowed names no path can reach: `src/a.c` means a.c in src, and an item with no name means its folder.
 */
const repairPaths = (dir: IFileDirNode): void => {
  Object.entries(dir.children).forEach(([oldName, child]) => {
    let name = oldName.replaceAll('/', '_') || 'unnamed';
    if (name !== oldName) {
      while (name in dir.children) name = `_${name}`;
      delete dir.children[oldName];
      dir.children[name] = child;
    }
    child.name = name;
    child.parentPath = dir.path;
    child.path = `${dir.path}/${name}`;
    if (child.type === 'dir') repairPaths(child);
  });
};

export class LocalStorageFS implements IFileSystem {
  root: IFileDirNode;

  initialize(): IFileDirNode {
    const data = localStorage.getItem('fileSystem');
    if (data) {
      this.root = JSON.parse(data);
      repairPaths(this.root);
    } else {
      this.root = INITIAL_LOCAL_STORAGE_FS;
      repairPaths(this.root);
      this.saveChanges(); // Save the initial structure to localStorage
    }

    return this.root;
  }

  constructor() {
    this.root = this.initialize();
  }

  addFile(file: IFileFileNode): boolean {
    const dir = this.getDirFromPath(file.parentPath);
    if (!dir) return false;

    if (dir.children[file.name] !== undefined) {
      return false;
    }
    dir.children[file.name] = file;
    this.saveChanges();
    return true;
  }

  addDir(dir: IFileDirNode): boolean {
    if (!dir.parentPath) return false;
    const parentDir = this.getDirFromPath(dir.parentPath);
    if (!parentDir) return false;

    if (parentDir.children[dir.name] !== undefined) {
      return false;
    }
    parentDir.children[dir.name] = dir;
    this.saveChanges();
    return true;
  }

  deleteFile(file: IFileFileNode | IFileDirNode): void {
    if (!file.parentPath) return;
    const parent = this.getDirFromPath(file.parentPath);
    if (parent && parent.children[file.name]) {
      delete parent.children[file.name];
      this.saveChanges();
    }
  }

  getFileFromPath(path: string): IFileFileNode | undefined {
    return this.findNodeByPath(path) as IFileFileNode | undefined;
  }

  getDirFromPath(path: string): IFileDirNode | undefined {
    return this.findNodeByPath(path) as IFileDirNode | undefined;
  }

  getRootDirectory(): IFileDirNode {
    return this.root;
  }

  /** Saves the tree to `localStorage`. When storage is full the tree stays in memory for the session. */
  saveChanges(): void {
    try {
      localStorage.setItem('fileSystem', JSON.stringify(this.root));
      useSaveStatusStore.setState({ status: 'saved' });
    } catch (error) {
      useSaveStatusStore.setState({ status: 'failed' });
      console.warn('Could not save the file tree to localStorage:', error);
    }
  }

  /**
   * The item at exactly this path. A missing part never falls back to the nearest folder: callers delete and edit
   * what they get.
   */
  // TODO: Not cached, refactor later to increase performance
  private findNodeByPath(path: string): IFileDirNode | IFileFileNode | undefined {
    const segments = path.split('/').filter(Boolean);
    if (segments[0] === this.root.name) segments.shift();

    return segments.reduce<IFileDirNode | IFileFileNode | undefined>(
      (node, segment) =>
        node?.type === 'dir' && Object.hasOwn(node.children, segment)
          ? node.children[segment]
          : undefined,
      this.root
    );
  }

  doesDirExists(dirPath: string): boolean {
    if (!dirPath) {
      return false;
    }

    const segments = dirPath.split('/').filter((seg) => seg !== '');
    let currDir: IFileDirNode = this.root;

    if (dirPath === this.root.name) {
      return true;
    }

    if (segments[0] === this.root.name) {
      segments.shift();
    }

    const isDirValid = segments.every((seg) => {
      if (currDir.type !== 'dir' || !currDir.children || !currDir.children[seg]) {
        return false;
      }

      const child = currDir.children[seg];
      // Check if the child is a directory
      if (child.type !== 'dir') {
        return false;
      }

      currDir = child;
      return true;
    });

    return isDirValid;
  }
}
