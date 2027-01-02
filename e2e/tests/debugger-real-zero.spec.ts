import { test, expect } from '../support/test';
import type { DebuggerPage } from '../support/debugger-page';

// A real 0 in the debugger (docs/structs-compiler.md, section 12): a node's
// value is ?? until a line writes it, then what was written, 0 included, in a
// tree and in a list alike. Stepping back shows ?? again. The program is
// e2e/programs/real_zero.c, whose comments say what each marked line shows:
// the debugger stops before the line runs.

/** Steps back once, and checks the editor highlights `line`. */
const stepBackTo = async (debuggerPage: DebuggerPage, line: number) => {
  await debuggerPage.stepBack();
  expect(await debuggerPage.currentLine(), `stepping back once, to line ${line}`).toBe(line);
};

/** The values drawn on the tree's nodes and on the list's, each sorted. */
const valuesDrawn = async (debuggerPage: DebuggerPage) => {
  const { tree, list } = await debuggerPage.settledPicture();
  return { tree: tree.nodes.map(({ label }) => label).sort(), list: list.map(({ label }) => label).sort() };
};

test.describe('a real 0 in the debugger', () => {
  test('real_zero.c: ?? until a 0 is written, then 0, in a tree and in a list, and ?? again stepping back', async ({
    debuggerPage,
  }) => {
    await debuggerPage.openProgram('real_zero.c');
    await debuggerPage.startSession();

    await debuggerPage.stepUntilLine(22);
    expect(await valuesDrawn(debuggerPage), 'real_zero.c line 22, before root->key = 0: root\'s key never written').toEqual({
      tree: ['??'],
      list: [],
    });

    await debuggerPage.stepUntilLine(23);
    expect(await valuesDrawn(debuggerPage), 'real_zero.c line 23, after root->key = 0').toEqual({ tree: ['0'], list: [] });

    await stepBackTo(debuggerPage, 22);
    expect(await valuesDrawn(debuggerPage), 'real_zero.c stepped back from line 23 to 22, before root->key = 0 again').toEqual({
      tree: ['??'],
      list: [],
    });

    await debuggerPage.stepUntilLine(25);
    expect(
      await valuesDrawn(debuggerPage),
      'real_zero.c line 25, before list->value = 0: the list node\'s value never written, the tree\'s 0 still drawn',
    ).toEqual({ tree: ['0'], list: ['??'] });

    await debuggerPage.stepUntilLine(26);
    expect(await valuesDrawn(debuggerPage), 'real_zero.c line 26, after list->value = 0').toEqual({ tree: ['0'], list: ['0'] });

    await stepBackTo(debuggerPage, 25);
    expect(await valuesDrawn(debuggerPage), 'real_zero.c stepped back from line 26 to 25, before list->value = 0 again').toEqual({
      tree: ['0'],
      list: ['??'],
    });
    expect(debuggerPage.consoleErrors(), 'real_zero.c to line 26 and back: console errors').toEqual([]);
  });
});
