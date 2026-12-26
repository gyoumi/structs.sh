// @vitest-environment jsdom
import '@/test/setup';
import type { Ace } from 'ace-builds';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import CodeEditor from '@/visualiser-debugger/Component/CodeEditor/CodeEditor';
import useConsolePathStore from '@/visualiser-debugger/Store/consolePathStore';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';
import { onboardingStore } from '@/visualiser-debugger/Store/onboardingStore';
import { useSaveStatusStore } from '@/visualiser-debugger/Store/saveStatusStore';
import { useUserFsStateStore } from '@/visualiser-debugger/Store/userFsStateStore';
import WorkspaceSelector from './FileManager';
import { LocalStorageFS } from './FS/LocalStorageFS';
import { endOfTask, itemsIn, seedStorage, storedTree, type TreeSpec } from './FS/testTrees';

const SAVE_FAILED =
  'Couldn’t save your files to this browser. Copy your code somewhere safe before you leave.';

const fsStoreAtLoad = useUserFsStateStore.getState();
const onboardingAtLoad = onboardingStore.getState();
const consoleAtLoad = useConsolePathStore.getState();
const globalAtLoad = useGlobalStore.getState();
const saveStatusAtLoad = useSaveStatusStore.getState();
const realSetItem = Storage.prototype.setItem;

/** The longest value `localStorage` accepts; longer ones throw QuotaExceededError, as a full browser does. */
let room: number;
/** Every value a save tried to write to `localStorage['fileSystem']`, whether it fit or not. */
let saveAttempts: string[];

beforeEach(() => {
  localStorage.clear();
  room = Infinity;
  saveAttempts = [];
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function setItem(
    this: Storage,
    key: string,
    value: string
  ) {
    if (key === 'fileSystem') saveAttempts.push(value);
    if (value.length > room) {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    }
    realSetItem.call(this, key, value);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  useUserFsStateStore.setState(fsStoreAtLoad, true);
  onboardingStore.setState(onboardingAtLoad, true);
  useConsolePathStore.setState(consoleAtLoad, true);
  useGlobalStore.setState(globalAtLoad, true);
  useSaveStatusStore.setState(saveStatusAtLoad, true);
});

/** Loads what `localStorage` holds (or a fresh browser's files) and shows the file pane and editor. */
const showPaneAndEditor = () => {
  useUserFsStateStore.setState({ ...fsStoreAtLoad, fileSystem: new LocalStorageFS() }, true);
  const { container } = render(
    <>
      <WorkspaceSelector />
      <CodeEditor />
    </>
  );
  const host = container.querySelector('.ace_editor') as
    | (Element & { env?: { editor?: Ace.Editor } })
    | null;
  const editor = host?.env?.editor;
  if (!editor) throw new Error('test setup: the code editor did not mount an Ace editor');
  return editor;
};

const click = (element: Element) =>
  act(() => {
    fireEvent.click(element);
  });
const clickRows = (...names: string[]) => names.forEach((name) => click(screen.getByText(name)));
const button = (name: string) => screen.getByRole('button', { name, hidden: true });
const createFile = (name: string) => {
  click(button('Create new file'));
  act(() => {
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: name } });
  });
  click(button('Create'));
};
const deleteAndConfirm = () => {
  click(button('Delete this file'));
  click(button('Delete'));
};
const typeInto = (editor: Ace.Editor, text: string) =>
  act(() => {
    editor.execCommand('insertstring', text);
  });
const shell = () => useConsolePathStore.getState();
const fileSystem = () => useUserFsStateStore.getState().fileSystem;
/** Lets pending saves and re-renders finish. */
const settle = () => act(endOfTask);

/** How many save-failure alerts the page shows. */
const saveAlerts = () =>
  screen
    .queryAllByRole('alert', { hidden: true })
    .filter((element) => element.textContent?.includes(SAVE_FAILED)).length;
const storedRaw = () => localStorage.getItem('fileSystem');
const inMemory = () => itemsIn(fileSystem().getRootDirectory()).join(', ');
const dataInMemory = (path: string) => fileSystem().getFileFromPath(path)?.data;

describe('when storage is full, every way of saving shows the alert and keeps the change in memory', () => {
  const tree: TreeSpec = { 'a.c': 'A' };
  test.each([
    {
      way: 'typing "x" into open root/a.c',
      run: (editor: Ace.Editor) => {
        clickRows('root', 'a.c');
        room = 0;
        typeInto(editor, 'x');
      },
      memory: () => `root/a.c holds ${JSON.stringify(dataInMemory('root/a.c'))}`,
      expected: 'root/a.c holds "xA"',
    },
    {
      way: 'Create File "new.c"',
      run: () => {
        room = 0;
        createFile('new.c');
      },
      memory: inMemory,
      expected: 'root/a.c, root/new.c',
    },
    {
      way: 'Delete + confirm on open root/a.c',
      run: () => {
        clickRows('root', 'a.c');
        room = 0;
        deleteAndConfirm();
      },
      memory: inMemory,
      expected: '',
    },
    {
      way: 'touch t.c',
      run: () => {
        room = 0;
        act(() => shell().createNewFile('t.c'));
      },
      memory: inMemory,
      expected: 'root/a.c, root/t.c',
    },
    {
      way: 'mkdir d',
      run: () => {
        room = 0;
        act(() => shell().createNewDir('d'));
      },
      memory: inMemory,
      expected: 'root/a.c, root/d/',
    },
    {
      way: 'rm a.c',
      run: () => {
        room = 0;
        act(() => shell().removeFile('a.c'));
      },
      memory: inMemory,
      expected: '',
    },
  ])('$way', async ({ way, run, memory, expected }) => {
    seedStorage(tree);
    const before = storedRaw();
    const editor = showPaneAndEditor();
    expect(saveAlerts(), `stored {a.c: "A"}, loaded: save-failure alerts before any change`).toBe(
      0
    );
    run(editor);
    await settle();
    const where = `stored {a.c: "A"}, storage full, ${way}`;
    expect(saveAlerts(), `${where}: save-failure alerts with text "${SAVE_FAILED}"`).toBe(1);
    expect(memory(), `${where}: the change in memory`).toBe(expected);
    expect(storedRaw(), `${where}: localStorage (expected the tree as stored before)`).toBe(before);
  });

  test('the first save on a fresh browser', async () => {
    room = 0;
    showPaneAndEditor();
    await settle();
    const where = 'nothing stored, storage full, page loaded';
    expect(saveAlerts(), `${where}: save-failure alerts with text "${SAVE_FAILED}"`).toBe(1);
    expect(inMemory(), `${where}: starter files in memory`).toContain('root/2521_Tut02/');
    expect(storedRaw(), `${where}: localStorage['fileSystem']`).toBeNull();
  });
});

test('one alert while saves fail, gone after a save works, which stores every unsaved change', async () => {
  seedStorage({ 'a.c': 'A' });
  const editor = showPaneAndEditor();
  clickRows('root', 'a.c');
  typeInto(editor, '1');
  await settle();
  expect(saveAlerts(), 'room to save, typed "1" into root/a.c: save-failure alerts').toBe(0);

  room = 0;
  typeInto(editor, '2');
  await settle();
  createFile('new.c');
  await settle();
  typeInto(editor, '3');
  await settle();
  const failing = 'storage full, then typed "2", Create File "new.c", typed "3"';
  expect(saveAlerts(), `${failing}: save-failure alerts (expected one, not one per failure)`).toBe(
    1
  );

  room = Infinity;
  typeInto(editor, '4');
  await settle();
  const freed = `${failing}, then storage freed and typed "4"`;
  expect(saveAlerts(), `${freed}: save-failure alerts`).toBe(0);
  expect(
    itemsIn(storedTree()).join(', '),
    `${freed}: stored items (expected new.c from the failed saves)`
  ).toBe('root/a.c, root/new.c');
  expect(storedTree().children['a.c'], `${freed}: stored root/a.c`).toMatchObject({
    data: '1234A',
  });
});

describe('replacing all of a file in one action', () => {
  const NEW = 'x'.repeat(60);
  const replaceAll: { action: string; run: (editor: Ace.Editor, text: string) => void }[] = [
    {
      action: 'paste over select all',
      run: (editor, text) => {
        editor.selectAll();
        editor.execCommand('paste', text);
      },
    },
    {
      action: 'editor.session.replace over the whole text',
      run: (editor, text) => {
        editor.selectAll();
        editor.session.replace(editor.getSelectionRange(), text);
      },
    },
    {
      action: 'select all then insert',
      run: (editor, text) => {
        editor.selectAll();
        editor.execCommand('insertstring', text);
      },
    },
  ];

  test.each(replaceAll)(
    "$action with text that doesn't fit keeps the stored copy",
    async ({ action, run }) => {
      seedStorage({ 'a.c': 'old text' });
      const editor = showPaneAndEditor();
      clickRows('root', 'a.c');
      // Room for the stored tree with a.c emptied, but not with 60 characters in it.
      room = storedRaw()!.length + 3;
      act(() => run(editor, NEW));
      await settle();
      const where = `stored a.c "old text", opened it, ${action} with 60 x's that don't fit`;
      expect(storedTree().children['a.c'], `${where}: stored root/a.c`).toMatchObject({
        data: 'old text',
      });
      expect(saveAlerts(), `${where}: save-failure alerts`).toBe(1);
      expect(dataInMemory('root/a.c'), `${where}: root/a.c in memory`).toBe(NEW);
    }
  );

  test('editor.session.replace with text that fits never stores the file emptied', async () => {
    seedStorage({ 'a.c': 'old text' });
    const editor = showPaneAndEditor();
    clickRows('root', 'a.c');
    saveAttempts = [];
    act(() => replaceAll[1].run(editor, 'new text'));
    await settle();
    const where = 'stored a.c "old text", opened it, editor.session.replace with "new text"';
    const savedData = saveAttempts.map((raw) => JSON.parse(raw).children['a.c'].data);
    expect(
      savedData.filter((data) => data !== 'new text'),
      `${where}: root/a.c in saves other than the finished text (all saves: ${JSON.stringify(savedData)})`
    ).toEqual([]);
    expect(storedTree().children['a.c'], `${where}: stored root/a.c`).toMatchObject({
      data: 'new text',
    });
  });
});
