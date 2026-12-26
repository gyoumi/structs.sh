// @vitest-environment jsdom
import '@/test/setup';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { LocalStorageFS } from '@/visualiser-debugger/Component/FileTree/FS/LocalStorageFS';
import { seedStorage } from '@/visualiser-debugger/Component/FileTree/FS/testTrees';
import useConsolePathStore from '@/visualiser-debugger/Store/consolePathStore';
import { useFrontendStateStore } from '@/visualiser-debugger/Store/frontendStateStore';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';
import { useUserFsStateStore } from '@/visualiser-debugger/Store/userFsStateStore';
import Console from './Console';

const storesConsoleTouches = [
  useConsolePathStore,
  useFrontendStateStore,
  useGlobalStore,
  useUserFsStateStore,
] as { getState(): object; setState(state: object, replace: true): void }[];
const statesAtLoad = storesConsoleTouches.map((store) => store.getState());
const fsAtLoad = useUserFsStateStore.getState();

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  storesConsoleTouches.forEach((store, i) => store.setState(statesAtLoad[i], true));
});

/** Loads a tree with root/a.c, selects `openFile` (nothing when ''), shows the console and starts a session. */
const startSessionWith = (openFile: string) => {
  seedStorage({ 'a.c': 'A' });
  useUserFsStateStore.setState(
    {
      ...fsAtLoad,
      fileSystem: new LocalStorageFS(),
      ...(openFile ? { currFocusFilePath: openFile, currFocusDirPath: 'root' } : {}),
    },
    true
  );
  render(<Console scrollToBottom={() => {}} />);
  act(() => {
    useFrontendStateStore.getState().setActive(true);
  });
};
/** The gcc lines the console shows, as one string (`''` for none). */
const gccLines = () =>
  screen
    .queryAllByText(/gcc -g/)
    .map((line) => line.textContent)
    .join(' | ');

describe('the gcc line when a session starts', () => {
  test.each([
    { open: 'root/a.c', what: 'root/a.c open', lines: 'structs.sh/root % gcc -g a.c -o a' },
    { open: '', what: 'nothing selected', lines: '' },
    { open: 'root/gone.c', what: 'the missing root/gone.c selected', lines: '' },
  ])('$what', ({ open, what, lines }) => {
    startSessionWith(open);
    expect(gccLines(), `${what}, session started: gcc lines shown`).toBe(lines);
  });

  test('deleting the open file during a session neither crashes nor prints another line', () => {
    startSessionWith('root/a.c');
    act(() => {
      useConsolePathStore.getState().removeFile('a.c');
    });
    expect(gccLines(), 'root/a.c open, session started, then rm a.c: gcc lines shown').toBe(
      'structs.sh/root % gcc -g a.c -o a'
    );
  });
});
