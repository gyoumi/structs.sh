// @vitest-environment jsdom
import '@/test/setup';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import {
  InspectorTabs,
  MAIN_VARIABLES,
  NODE_TYPE,
  PREPEND_VARIABLES,
  STEPS,
  chooseRole,
  newUser,
  printed,
  putSteps,
  roleOf,
  showStep,
  withoutAnimations,
} from '@/test/configurePanel';
import {
  clickCompile,
  fire,
  openFile,
  renderWithFiles,
  resetDebuggerAroundEachTest,
  startSession,
} from '@/test/debuggerSession';
import VisualizerMain from '@/visualiser-debugger/Component/VisualizerMain';
import reverseLine24 from '@/visualiser-debugger/Component/Visualizer/Parser/fixtures/wasm-delete-reverse-line24.json';
import { useFrontendStateStore } from '@/visualiser-debugger/Store/frontendStateStore';
import type {
  Addr,
  Heap,
  MemoryValue,
  ProgramState,
  Stack,
} from '@/visualiser-debugger/Types/programState';

resetDebuggerAroundEachTest();
withoutAnimations();

const LOADED = '4 steps of linked_list.c loaded (main, prepend, main, prepend)';

/** The panel with the four steps loaded, at the step with this index. No types are declared. */
const showPanelAt = (index: number) => {
  putSteps(STEPS, index);
  render(<InspectorTabs />);
};

describe('Stack Variable lists the variables of the step shown', () => {
  test.each([
    { index: 0, step: 'step 0, in main', expected: MAIN_VARIABLES },
    { index: 1, step: 'step 1, in prepend', expected: PREPEND_VARIABLES },
    { index: 2, step: 'step 2, back in main', expected: MAIN_VARIABLES },
    { index: 3, step: 'step 3, the latest, in prepend', expected: PREPEND_VARIABLES },
  ])('at $step', ({ index, step, expected }) => {
    showPanelAt(index);
    expect(printed(), `${LOADED}, showing ${step}: variables listed`).toEqual(expected);
  });

  test('follows the timeline back, forward and across a jump', () => {
    showPanelAt(3);
    showStep(2);
    expect(printed(), `${LOADED}, from step 3 back to step 2, in main: variables listed`).toEqual(
      MAIN_VARIABLES
    );
    showStep(3);
    expect(printed(), `${LOADED}, forward to step 3 again, in prepend: variables listed`).toEqual(
      PREPEND_VARIABLES
    );
    showStep(0);
    expect(printed(), `${LOADED}, jumped from step 3 to step 0, in main: variables listed`).toEqual(
      MAIN_VARIABLES
    );
    showStep(1);
    expect(printed(), `${LOADED}, forward to step 1, in prepend: variables listed`).toEqual(
      PREPEND_VARIABLES
    );
  });

  test('keeps the order the step gives its variables', () => {
    const [main] = STEPS;
    const { list, done } = main.variables;
    putSteps([{ ...main, variables: { done, list } }, STEPS[1]], 0);
    render(<InspectorTabs />);
    expect(printed(), 'at step 0 of 2, which gives done before list: variables listed').toEqual([
      'int done',
      'struct node * list',
    ]);
  });
});

describe('Stack Variable in a session started with Compile', () => {
  const startWithSteps = () => {
    renderWithFiles({ 'linked_list.c': 'int main(void) {}' }, <InspectorTabs />);
    openFile('root/linked_list.c');
    startSession();
    STEPS.forEach((step) => fire((events) => events.state(step)));
    const loaded = useFrontendStateStore.getState().states.length;
    expect(loaded, 'test setup: steps on the timeline after the debugger sent 4').toBe(4);
  };

  test('lists nothing before any step arrives, then lists step 0 once Play loads steps on a fresh session', () => {
    renderWithFiles({ 'linked_list.c': 'int main(void) {}' }, <InspectorTabs />);
    openFile('root/linked_list.c');
    startSession();
    expect(printed(), 'compiled, no steps sent yet: variables listed').toEqual([]);
    STEPS.forEach((step) => fire((events) => events.state(step)));
    expect(
      printed(),
      'compiled, then the debugger sent 4 steps on a fresh session: step 0 is shown and its variables listed'
    ).toEqual(MAIN_VARIABLES);
  });

  test('lists nothing after another Compile', () => {
    startWithSteps();
    showStep(0);
    expect(
      printed(),
      'compiled, 4 steps loaded, showing step 0, in main: variables listed'
    ).toEqual(MAIN_VARIABLES);
    clickCompile();
    expect(printed(), 'Compile clicked again while step 0 was shown: variables listed').toEqual([]);
    fire((events) => events.sessionStarted());
    expect(printed(), 'the second session started, no step of it shown: variables listed').toEqual(
      []
    );
  });
});

describe('a role chosen for a variable', () => {
  test.each([
    { variable: 'struct node * list', before: 'Linked List Node', chosen: 'Not Visualized' },
    { variable: 'int done', before: 'Not Visualized', chosen: 'Linked List Node' },
  ])('holds for $variable at every step that has it', async ({ variable, before, chosen }) => {
    const user = newUser();
    showPanelAt(0);
    const start = `${LOADED}, at step 0, in main`;
    expect(roleOf(variable), `${start}: role of \`${variable}\` before any choice`).toBe(before);

    await chooseRole(user, variable, chosen);
    const after = `${start}, "${chosen}" chosen for \`${variable}\``;
    await waitFor(() => expect(roleOf(variable), `${after}: its role`).toBe(chosen));

    showStep(1);
    expect(printed(), `${after}, forward to step 1, in prepend: variables listed`).toEqual(
      PREPEND_VARIABLES
    );
    showStep(2);
    expect(roleOf(variable), `${after}, on to step 2, in main again: its role`).toBe(chosen);
    showStep(0);
    expect(roleOf(variable), `${after}, back to step 0: its role`).toBe(chosen);
  });
});

// B38: a stack variable's role belongs to the function it was chosen in, not to every variable of that name.
describe('B38: a role chosen for a stack variable holds only in its own function', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });
  afterEach(() => vi.restoreAllMocks());

  const node = (addr: Addr, value: number, next: string): MemoryValue => ({
    addr,
    typeName: 'struct node',
    value: {
      value: { typeName: 'int', value },
      next: { typeName: 'struct node *', value: next },
    },
  });
  const pointer = (addr: string, value: string): MemoryValue => ({
    addr,
    typeName: 'struct node *',
    value,
  });
  const int = (addr: string, value: number): MemoryValue => ({ addr, typeName: 'int', value });
  const stepIn = (
    fileName: string,
    fn: string,
    lineNumber: number,
    variables: Stack,
    heap: Heap
  ): ProgramState => ({
    location: { fileName, lineText: '', lineNumber, function: fn },
    variables,
    heap,
  });

  // e2e/programs/delete.c on the list 1 -> 2 -> 3 (0x102a0 -> 0x10290 -> 0x10280). prepend and delete_first are
  // written to match the wasm recording of reverse() at line 24, which is used as it was recorded.
  const LIST: Heap = {
    '0x102a0': node('0x102a0', 1, '0x10290'),
    '0x10290': node('0x10290', 2, '0x10280'),
    '0x10280': node('0x10280', 3, '0x0'),
  };
  const REVERSED: Heap = {
    '0x10280': node('0x10280', 3, '0x10290'),
    '0x10290': node('0x10290', 2, '0x102a0'),
    '0x102a0': node('0x102a0', 1, '0x0'),
  };
  const DELETE_STEPS = [
    stepIn(
      'delete.c',
      'prepend',
      12,
      {
        head: pointer('0xffec', '0x10290'),
        value: int('0xffe8', 1),
        n: pointer('0xffe4', '0x102a0'),
      },
      LIST
    ),
    reverseLine24 as unknown as ProgramState,
    stepIn(
      'delete.c',
      'delete_first',
      16,
      {
        head: pointer('0xffec', '0x10280'),
        rest: pointer('0xffe8', '0xaaaaaaaa'),
      },
      REVERSED
    ),
  ];
  const DELETE =
    'delete.c: step 0 in prepend (head -> 2, n -> 1), step 1 in reverse (head -> 1), step 2 in delete_first (head -> 3)';
  const HEAD = 'struct node * head';
  const ON = 'Linked List Node';
  const OFF = 'Not Visualized';

  const compileWith = (steps: ProgramState[]) => {
    startSession();
    fire((events) => events.typeDeclaration(NODE_TYPE));
    fire((events) => steps.forEach((step) => events.state(step)));
  };
  const renderDebugger = (file: string, steps: ProgramState[]) => {
    renderWithFiles(
      { [file]: 'int main(void) {}' },
      <>
        <InspectorTabs />
        <VisualizerMain />
      </>
    );
    openFile(`root/${file}`);
    compileWith(steps);
    return newUser();
  };
  /** The names labelled beside nodes in the drawing, sorted. */
  const drawnPointers = () => {
    const svg = document.querySelector('.visualizer svg');
    if (!svg) throw new Error('VisualizerMain rendered no <svg>');
    return Array.from(svg.querySelectorAll('g'))
      .filter((g) => !g.querySelector('circle') && g.querySelector('text'))
      .flatMap((g) =>
        Array.from(g.querySelectorAll('text'), (t) =>
          (t.textContent ?? '').replace(/,$/, '').trim()
        )
      )
      .sort();
  };
  /** The role each of `rows` shows, and the pointer labels drawn. */
  const panel = (...rows: string[]) => ({
    roles: Object.fromEntries(rows.map((row) => [row, roleOf(row)])),
    pointers: drawnPointers(),
  });
  const shown = (roles: Record<string, string>, pointers: string[]) => ({ roles, pointers });

  test('head turned off in prepend stays on in reverse and delete_first, and each function keeps its own choice', async () => {
    const user = renderDebugger('delete.c', DELETE_STEPS);
    const before = `${DELETE}, no choice yet`;
    showStep(0);
    await waitFor(() =>
      expect(panel(HEAD), `${before}, at step 0 in prepend`).toEqual(
        shown({ [HEAD]: ON }, ['head', 'n'])
      )
    );

    await chooseRole(user, HEAD, OFF);
    const offInPrepend = `${DELETE}, head turned off in prepend`;
    showStep(0);
    await waitFor(() =>
      expect(panel(HEAD), `${offInPrepend}, at step 0 in prepend`).toEqual(
        shown({ [HEAD]: OFF }, ['n'])
      )
    );
    showStep(1);
    await waitFor(() =>
      expect(panel(HEAD), `${offInPrepend}, forward to step 1 in reverse`).toEqual(
        shown({ [HEAD]: ON }, ['head'])
      )
    );
    showStep(2);
    await waitFor(() =>
      expect(panel(HEAD), `${offInPrepend}, forward to step 2 in delete_first`).toEqual(
        shown({ [HEAD]: ON }, ['head'])
      )
    );
    showStep(0);
    await waitFor(() =>
      expect(panel(HEAD), `${offInPrepend}, back to step 0 in prepend`).toEqual(
        shown({ [HEAD]: OFF }, ['n'])
      )
    );
    showStep(1);
    await waitFor(() =>
      expect(panel(HEAD), `${offInPrepend}, forward to step 1 in reverse again`).toEqual(
        shown({ [HEAD]: ON }, ['head'])
      )
    );

    await chooseRole(user, HEAD, OFF);
    const offInReverse = `${offInPrepend}, then in reverse`;
    showStep(1);
    await waitFor(() =>
      expect(panel(HEAD), `${offInReverse}, at step 1 in reverse`).toEqual(
        shown({ [HEAD]: OFF }, [])
      )
    );
    showStep(2);
    await waitFor(() =>
      expect(panel(HEAD), `${offInReverse}, forward to step 2 in delete_first`).toEqual(
        shown({ [HEAD]: ON }, ['head'])
      )
    );
    showStep(0);
    await waitFor(() =>
      expect(panel(HEAD), `${offInReverse}, back to step 0 in prepend`).toEqual(
        shown({ [HEAD]: OFF }, ['n'])
      )
    );
    showStep(1);
    await waitFor(() =>
      expect(panel(HEAD), `${offInReverse}, forward to step 1 in reverse`).toEqual(
        shown({ [HEAD]: OFF }, [])
      )
    );
  });

  test('a non-pointer turned on, then off, in one function leaves the same name alone in the others', async () => {
    const COUNTS =
      'count.c: step 0 in main (int count), step 1 in helper (int count), step 2 in walk (struct node * count -> 2)';
    const user = renderDebugger('count.c', [
      stepIn('count.c', 'main', 14, { count: int('0xfff0', 3) }, LIST),
      stepIn('count.c', 'helper', 4, { count: int('0xffd0', 0) }, LIST),
      stepIn('count.c', 'walk', 9, { count: pointer('0xffc0', '0x10290') }, LIST),
    ]);
    const INT = 'int count';
    const POINTER = 'struct node * count';
    showStep(0);
    await waitFor(() =>
      expect(panel(INT), `${COUNTS}, no choice yet, at step 0 in main`).toEqual(
        shown({ [INT]: OFF }, [])
      )
    );

    await chooseRole(user, INT, ON);
    const onInMain = `${COUNTS}, count turned on in main`;
    showStep(0);
    await waitFor(() =>
      expect(panel(INT), `${onInMain}, at step 0 in main`).toEqual(shown({ [INT]: ON }, []))
    );
    showStep(1);
    await waitFor(() =>
      expect(panel(INT), `${onInMain}, forward to step 1 in helper`).toEqual(
        shown({ [INT]: OFF }, [])
      )
    );
    showStep(2);
    await waitFor(() =>
      expect(panel(POINTER), `${onInMain}, forward to step 2 in walk`).toEqual(
        shown({ [POINTER]: ON }, ['count'])
      )
    );

    showStep(0);
    await waitFor(() =>
      expect(panel(INT), `${onInMain}, back to step 0 in main`).toEqual(shown({ [INT]: ON }, []))
    );
    await chooseRole(user, INT, OFF);
    const offInMain = `${onInMain}, then off again in main`;
    showStep(0);
    await waitFor(() =>
      expect(panel(INT), `${offInMain}, at step 0 in main`).toEqual(shown({ [INT]: OFF }, []))
    );
    showStep(1);
    await waitFor(() =>
      expect(panel(INT), `${offInMain}, forward to step 1 in helper`).toEqual(
        shown({ [INT]: OFF }, [])
      )
    );
    showStep(2);
    await waitFor(() =>
      expect(panel(POINTER), `${offInMain}, forward to step 2 in walk`).toEqual(
        shown({ [POINTER]: ON }, ['count'])
      )
    );
  });

  test('another Compile clears the roles chosen in every function', async () => {
    const user = renderDebugger('delete.c', DELETE_STEPS);
    showStep(0);
    await chooseRole(user, HEAD, OFF);
    const offInPrepend = `${DELETE}, head turned off in prepend`;
    showStep(0);
    await waitFor(() =>
      expect(panel(HEAD), `${offInPrepend}, at step 0 in prepend`).toEqual(
        shown({ [HEAD]: OFF }, ['n'])
      )
    );
    showStep(1);
    await waitFor(() =>
      expect(panel(HEAD), `${offInPrepend}, at step 1 in reverse`).toEqual(
        shown({ [HEAD]: ON }, ['head'])
      )
    );
    await chooseRole(user, HEAD, OFF);
    const offInBoth = `${offInPrepend} and reverse`;
    showStep(1);
    await waitFor(() =>
      expect(panel(HEAD), `${offInBoth}, at step 1 in reverse`).toEqual(shown({ [HEAD]: OFF }, []))
    );

    clickCompile();
    compileWith(DELETE_STEPS);
    const again = `${offInBoth}, then compiled again`;
    showStep(0);
    await waitFor(() =>
      expect(panel(HEAD), `${again}, at step 0 in prepend`).toEqual(
        shown({ [HEAD]: ON }, ['head', 'n'])
      )
    );
    showStep(1);
    await waitFor(() =>
      expect(panel(HEAD), `${again}, at step 1 in reverse`).toEqual(shown({ [HEAD]: ON }, ['head']))
    );
  });

  test('names Object.prototype holds are ordinary names in every function', async () => {
    const NAMES = ['constructor', '__proto__', 'toString'] as const;
    const variables = (base: number): Stack =>
      Object.fromEntries([
        ['constructor', pointer(`0x${base.toString(16)}`, '0x102a0')],
        ['__proto__', int(`0x${(base + 4).toString(16)}`, 7)],
        ['toString', pointer(`0x${(base + 8).toString(16)}`, '0x10290')],
      ]);
    const OWN = `proto.c: step 0 in first and step 1 in second, each with ${NAMES.join(', ')}`;
    const user = renderDebugger('proto.c', [
      stepIn('proto.c', 'first', 5, variables(0xfff0), LIST),
      stepIn('proto.c', 'second', 11, variables(0xffd0), LIST),
    ]);
    const ROWS = ['struct node * constructor', 'int __proto__', 'struct node * toString'];
    const [CONSTRUCTOR, PROTO, TO_STRING] = ROWS;
    const defaults = shown({ [CONSTRUCTOR]: ON, [PROTO]: OFF, [TO_STRING]: ON }, [
      'constructor',
      'toString',
    ]);
    showStep(0);
    await waitFor(() =>
      expect(panel(...ROWS), `${OWN}, no choice yet, at step 0 in first`).toEqual(defaults)
    );
    showStep(1);
    await waitFor(() =>
      expect(panel(...ROWS), `${OWN}, no choice yet, at step 1 in second`).toEqual(defaults)
    );

    showStep(0);
    await chooseRole(user, CONSTRUCTOR, OFF);
    await chooseRole(user, PROTO, ON);
    await chooseRole(user, TO_STRING, OFF);
    const flipped = `${OWN}, all three flipped in first`;
    showStep(0);
    await waitFor(() =>
      expect(panel(...ROWS), `${flipped}, at step 0 in first`).toEqual(
        shown({ [CONSTRUCTOR]: OFF, [PROTO]: ON, [TO_STRING]: OFF }, [])
      )
    );
    showStep(1);
    await waitFor(() =>
      expect(panel(...ROWS), `${flipped}, forward to step 1 in second`).toEqual(defaults)
    );
  });
});
