// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { LocalStorageFS } from '@/visualiser-debugger/Component/FileTree/FS/LocalStorageFS';
import { seedStorage, storedItems } from '@/visualiser-debugger/Component/FileTree/FS/testTrees';
import useConsolePathStore from './consolePathStore';
import { useGlobalStore } from './globalStateStore';
import { useUserFsStateStore } from './userFsStateStore';

const consoleAtLoad = useConsolePathStore.getState();
const fsAtLoad = useUserFsStateStore.getState();
const globalAtLoad = useGlobalStore.getState();

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  useConsolePathStore.setState(consoleAtLoad, true);
  useUserFsStateStore.setState(fsAtLoad, true);
  useGlobalStore.setState(globalAtLoad, true);
});

const TREE = { 'a.c': 'A', work: { 'main.c': 'M', sub: {} } };
const ALL = ['root/a.c', 'root/work/', 'root/work/main.c', 'root/work/sub/'];
const without = (...gone: string[]) => ALL.filter((item) => !gone.includes(item));
const list = (items: string[]) => items.join(', ');

type Selection = { currFocusFilePath: string; currFocusDirPath: string };

/** Loads TREE, selects `selected` (nothing by default) and starts the console in `cwd`. */
const startIn = (cwd: string, selected?: Selection) => {
  seedStorage(TREE);
  useUserFsStateStore.setState(
    { ...fsAtLoad, ...selected, fileSystem: new LocalStorageFS() },
    true
  );
  useGlobalStore.getState().resetConsoleChunks();
  useConsolePathStore.getState().updatePrefixPath(cwd);
};
const shell = () => useConsolePathStore.getState();
const printed = () => useGlobalStore.getState().consoleChunks.join('');
const stored = () => list(storedItems());
const selection = ({ currFocusFilePath, currFocusDirPath }: Selection) =>
  `file ${JSON.stringify(currFocusFilePath)}, folder ${JSON.stringify(currFocusDirPath)}`;

describe('rm PATH deletes only the file at exactly that path', () => {
  test.each([
    { cwd: 'root/work', path: 'main.c', out: '', items: without('root/work/main.c') },
    { cwd: 'root', path: 'work/main.c', out: '', items: without('root/work/main.c') },
    { cwd: 'root/work', path: 'sub', out: 'rm: sub: is not a file\n', items: ALL },
    { cwd: 'root/work', path: 'gone.c', out: 'rm: gone.c: No such file exists\n', items: ALL },
    { cwd: 'root', path: 'nope/a.c', out: 'rm: nope/a.c: No such file exists\n', items: ALL },
    { cwd: 'root/work', path: 'main.c/x', out: 'rm: main.c/x: No such file exists\n', items: ALL },
    { cwd: 'root/work', path: '../a.c', out: 'rm: ../a.c: No such file exists\n', items: ALL },
    { cwd: 'root', path: 'constructor', out: 'rm: constructor: No such file exists\n', items: ALL },
  ])('in $cwd: rm $path', ({ cwd, path, out, items }) => {
    startIn(cwd);
    shell().removeFile(path);
    expect(printed(), `in ${cwd}, rm ${path}: printed`).toBe(out);
    expect(stored(), `in ${cwd}, rm ${path}: stored items`).toBe(list(items));
  });
});

describe('rm and the selection', () => {
  test('rm of the open file selects nothing (no file, folder root)', () => {
    startIn('root/work', { currFocusFilePath: 'root/work/main.c', currFocusDirPath: 'root/work' });
    shell().removeFile('main.c');
    expect(
      selection(useUserFsStateStore.getState()),
      'root/work/main.c open, in root/work: rm main.c: selection'
    ).toBe('file "", folder "root"');
  });

  test('rm of another file leaves the selection alone', () => {
    const open = { currFocusFilePath: 'root/a.c', currFocusDirPath: 'root' };
    startIn('root/work', open);
    shell().removeFile('main.c');
    expect(
      selection(useUserFsStateStore.getState()),
      'root/a.c open, in root/work: rm main.c: selection'
    ).toBe(selection(open));
  });
});

describe('when the working folder was deleted', () => {
  const startInDeletedWork = () => {
    startIn('root/work');
    const { fileSystem } = useUserFsStateStore.getState();
    const work = fileSystem.getDirFromPath('root/work');
    if (!work) throw new Error('test setup: root/work not found');
    fileSystem.deleteFile(work);
  };

  test.each([
    { command: 'ls', run: () => shell().listFiles(), out: 'ls: .: No such file or directory\n' },
    {
      command: 'touch x.c',
      run: () => shell().createNewFile('x.c'),
      out: 'touch: x.c: No such file or directory\n',
    },
    {
      command: 'touch x.c y.c',
      run: () => shell().createNewFile('x.c y.c'),
      out: 'touch: x.c: No such file or directory\ntouch: y.c: No such file or directory\n',
    },
    {
      command: 'mkdir d',
      run: () => shell().createNewDir('d'),
      out: 'mkdir: d: No such file or directory\n',
    },
  ])('$command prints an error and stores nothing', ({ command, run, out }) => {
    startInDeletedWork();
    run();
    const where = `in root/work, root/work deleted, ${command}`;
    expect(printed(), `${where}: printed`).toBe(out);
    expect(stored(), `${where}: stored items`).toBe('root/a.c');
  });

  test.each([
    { command: 'cd ..', run: () => shell().changeDir('..'), out: '', prompt: 'structs.sh/root % ' },
    {
      command: 'cd root',
      run: () => shell().changeDir('root'),
      out: '',
      prompt: 'structs.sh/root % ',
    },
    {
      command: 'pwd',
      run: () => shell().printWorkingDir(),
      out: '/root/work\n',
      prompt: 'structs.sh/root/work % ',
    },
  ])('unchanged: $command', ({ command, run, out, prompt }) => {
    startInDeletedWork();
    run();
    const where = `in root/work, root/work deleted, ${command}`;
    expect(printed(), `${where}: printed`).toBe(out);
    expect(shell().prefix, `${where}: prompt`).toBe(prompt);
  });
});

describe('mkdir and touch in an existing folder', () => {
  test('mkdir a/b prints its message and creates nothing', () => {
    startIn('root');
    shell().createNewDir('a/b');
    expect(printed(), 'in root, mkdir a/b: printed').toMatch(
      /^mkdir: cannot create directory a\/b\n?$/
    );
    expect(stored(), 'in root, mkdir a/b: stored items').toBe(list(ALL));
  });

  test.each([
    { command: 'mkdir d', run: () => shell().createNewDir('d'), items: [...ALL, 'root/d/'] },
    { command: 'touch b.c', run: () => shell().createNewFile('b.c'), items: [...ALL, 'root/b.c'] },
    { command: 'touch a.c (exists)', run: () => shell().createNewFile('a.c'), items: ALL },
    // Console.tsx passes on what follows the first space.
    {
      command: 'touch  b.c (two spaces)',
      run: () => shell().createNewFile(' b.c'),
      items: [...ALL, 'root/b.c'],
    },
  ])('in root, $command', ({ command, run, items }) => {
    startIn('root');
    run();
    expect(printed(), `in root, ${command}: printed`).toBe('');
    expect(stored(), `in root, ${command}: stored items`).toBe(list(items));
  });
});

describe('cd', () => {
  test.each([
    { path: 'nope', out: 'cd: nope: No such file or directory\n', prompt: 'structs.sh/root % ' },
    {
      path: 'nope/a.c',
      out: 'cd: nope/a.c: No such file or directory\n',
      prompt: 'structs.sh/root % ',
    },
    {
      path: 'work/nope',
      out: 'cd: work/nope: No such file or directory\n',
      prompt: 'structs.sh/root % ',
    },
    { path: 'a.c', out: 'cd: a.c: Not a directory\n', prompt: 'structs.sh/root % ' },
    { path: 'work', out: '', prompt: 'structs.sh/root/work % ' },
  ])('in root: cd $path', ({ path, out, prompt }) => {
    startIn('root');
    shell().changeDir(path);
    expect(printed(), `in root, cd ${path}: printed`).toBe(out);
    expect(shell().prefix, `in root, cd ${path}: prompt`).toBe(prompt);
  });
});
