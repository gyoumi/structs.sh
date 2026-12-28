// @vitest-environment jsdom
import '@/test/setup';
import { describe, expect, test } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import {
  clickCompile,
  compiledFiles,
  endSession,
  fire,
  openFile,
  renderWithFiles,
  resetDebuggerAroundEachTest,
  startSession,
} from '@/test/debuggerSession';
import { storedItems } from '@/visualiser-debugger/Component/FileTree/FS/testTrees';
import useConsolePathStore from '@/visualiser-debugger/Store/consolePathStore';
import Console from './Console';

const PROMPT = 'structs.sh/root % ';
const GCC_A = `${PROMPT}gcc -g a.c -o a`;

resetDebuggerAroundEachTest();

/** Shows the console with root/a.c, root/b.c and the folder root/work stored, and `open` open (nothing when ''). */
const showConsoleWith = (open: string) => {
  renderWithFiles({ 'a.c': 'A', 'b.c': 'B', work: {} }, <Console scrollToBottom={() => {}} />);
  openFile(open);
};
/** The gcc lines the console shows, as one string (`''` for none). */
const gccLines = () =>
  screen
    .queryAllByText(/gcc -g/)
    .map((line) => line.textContent)
    .join(' | ');
const input = () => screen.getByRole<HTMLInputElement>('textbox');
const type = (text: string) =>
  act(() => {
    fireEvent.change(input(), { target: { value: input().value + text } });
  });
const pressEnter = () =>
  act(() => {
    fireEvent.keyDown(input(), { key: 'Enter' });
  });

describe('the gcc line when a session starts', () => {
  test.each([
    { open: 'root/a.c', what: 'root/a.c open', lines: GCC_A },
    { open: '', what: 'nothing selected', lines: '' },
    { open: 'root/gone.c', what: 'the missing root/gone.c selected', lines: '' },
  ])('$what', ({ open, what, lines }) => {
    showConsoleWith(open);
    startSession();
    expect(gccLines(), `${what}, Compile, session started: gcc lines shown`).toBe(lines);
  });

  test.each([
    { then: 'root/b.c', what: 'root/b.c selected' },
    { then: '', what: 'no file selected any more' },
  ])('names the compiled file with $what before the session starts', ({ then, what }) => {
    showConsoleWith('root/a.c');
    clickCompile();
    openFile(then);
    const where = `root/a.c open, Compile, then ${what}`;
    expect(gccLines(), `${where}, session not started yet: gcc lines shown`).toBe('');
    fire((events) => events.sessionStarted());
    expect(compiledFiles(), `${where}: files the debugger compiled`).toEqual(['a.c']);
    expect(gccLines(), `${where}, session started: gcc lines shown`).toBe(GCC_A);
  });

  test('comes before the program output', () => {
    showConsoleWith('root/a.c');
    clickCompile();
    fire((events) => {
      events.sessionStarted();
      events.output('hello\n');
    });
    const shown = Array.from(
      screen.getByText('hello').parentElement?.children ?? [],
      (line) => line.textContent
    );
    expect(
      shown,
      'root/a.c open, Compile, session started and "hello" printed at once: console lines'
    ).toEqual([GCC_A, 'hello']);
  });

  test('a second session of another file names that file, once', () => {
    showConsoleWith('root/a.c');
    startSession();
    openFile('root/b.c');
    startSession();
    expect(
      gccLines(),
      'session of root/a.c, root/b.c selected, Compile, session started: gcc lines shown'
    ).toBe(`${PROMPT}gcc -g b.c -o a`);
  });

  test('deleting the open file during a session neither crashes nor prints another line', () => {
    showConsoleWith('root/a.c');
    startSession();
    act(() => {
      useConsolePathStore.getState().removeFile('a.c');
    });
    expect(gccLines(), 'root/a.c open, session started, then rm a.c: gcc lines shown').toBe(GCC_A);
  });
});

/** The stages in which a file may be selected; each starts with root/a.c open. */
const STAGES = [
  { stage: 'before any session', reach: () => {}, lines: '', prompt: PROMPT },
  { stage: 'during a session', reach: startSession, lines: GCC_A, prompt: '' },
  {
    stage: 'after a session',
    reach: () => {
      startSession();
      endSession();
    },
    lines: GCC_A,
    prompt: PROMPT,
  },
];

describe('selecting another file', () => {
  test.each(STAGES)('$stage prints no gcc line', ({ stage, reach, lines }) => {
    showConsoleWith('root/a.c');
    reach();
    openFile('root/b.c');
    expect(gccLines(), `${stage} of root/a.c, root/b.c selected: gcc lines shown`).toBe(lines);
    openFile('root/a.c');
    expect(gccLines(), `${stage} of root/a.c, root/a.c selected again: gcc lines shown`).toBe(
      lines
    );
  });

  test.each(STAGES)('$stage keeps the half-typed line', ({ stage, reach, prompt }) => {
    showConsoleWith('root/a.c');
    reach();
    type('12');
    expect(input().value, `${stage} of root/a.c, typed "12": console input`).toBe(`${prompt}12`);
    openFile('root/b.c');
    expect(
      input().value,
      `${stage} of root/a.c, typed "12", then root/b.c selected: console input`
    ).toBe(`${prompt}12`);
  });
});

describe('the console input', () => {
  test('is emptied when a session starts and shows the prompt when it ends', () => {
    showConsoleWith('root/a.c');
    type('l');
    startSession();
    expect(input().value, 'typed "l" at the prompt, then a session started: console input').toBe(
      ''
    );
    type('12');
    endSession();
    expect(input().value, 'typed "12" in the session, then it ended: console input').toBe(PROMPT);
  });

  test('shows the new folder in the prompt after cd', () => {
    showConsoleWith('root/a.c');
    type('cd work');
    pressEnter();
    expect(input().value, 'entered "cd work" at the prompt of root: console input').toBe(
      'structs.sh/root/work % '
    );
  });
});

const WORK = 'structs.sh/root/work % ';
const ITEMS = ['root/a.c', 'root/b.c', 'root/work/', 'root/work/main.c'];

/** The lines the console shows, without the one being typed. */
const shownLines = () => {
  const output = input().closest('[role="button"]')?.firstElementChild;
  if (!output) throw new Error('test setup: the console has no output');
  return Array.from(output.children, (line) => line.textContent);
};
/** Enters `lines` in a console in root with ITEMS stored and nothing open, and reads what came of them. */
const enterLines = (...lines: string[]) => {
  renderWithFiles(
    { 'a.c': 'A', 'b.c': 'B', work: { 'main.c': 'M' } },
    <Console scrollToBottom={() => {}} />
  );
  lines.forEach((line) => {
    type(line);
    pressEnter();
  });
  const entered = lines.map((line) => `"${line}"`).join(', then ');
  return {
    what: `in root (a.c, b.c, work/main.c), entered ${entered}: console lines, prompt and stored items`,
    result: { shown: shownLines(), prompt: input().value, items: storedItems() },
  };
};
/** What enterLines should give: by default the prompt stays in root and nothing is stored or deleted. */
const outcome = (shown: string[], { prompt = PROMPT, items = ITEMS } = {}) => ({
  shown,
  prompt,
  items,
});

describe('a command counts only as a whole word', () => {
  test.each([
    'lsfoo',
    'touchy a.c',
    'touchy',
    'rmdir work',
    'rmx a.c',
    'mkdirx',
    'mkdirx d',
    'cdwork',
    'cdx work',
    'pwdx',
    'pwd x',
    'clear x',
    'LS',
  ])('"%s" does nothing and prints nothing', (line) => {
    const { what, result } = enterLines(line);
    expect(result, what).toEqual(outcome([`${PROMPT}${line}`]));
  });
});

describe('spaces around a command and its argument do not count', () => {
  test.each([
    { line: ' ls', out: ['a.c b.c work'] },
    { line: 'ls  ', out: ['a.c b.c work'] },
    { line: '  pwd', out: ['/root'] },
    { line: 'ls  work', out: ['main.c'] },
    { line: ' mkdir sp', items: [...ITEMS, 'root/sp/'] },
    { line: 'mkdir  d', items: [...ITEMS, 'root/d/'] },
    { line: '  mkdir   b c  ', items: [...ITEMS, 'root/b c/'] },
    { line: 'touch  c.c', items: [...ITEMS, 'root/c.c'] },
    { line: ' touch  c.c   d.c ', items: [...ITEMS, 'root/c.c', 'root/d.c'] },
    { line: 'rm  a.c', items: ITEMS.slice(1) },
    { line: ' rm a.c', items: ITEMS.slice(1) },
    { line: 'cd  work', prompt: WORK },
    { line: '  cd work ', prompt: WORK },
  ])('"$line"', ({ line, out = [], items, prompt }) => {
    const { what, result } = enterLines(line);
    expect(result, what).toEqual(outcome([`${PROMPT}${line}`, ...out], { items, prompt }));
  });

  test('" clear " empties the console', () => {
    const { what, result } = enterLines('pwd', ' clear ');
    expect(result, what).toEqual(outcome([]));
  });
});

describe('a command without an argument', () => {
  test.each([
    { line: 'mkdir', out: ['mkdir: missing operand'] },
    { line: 'mkdir  ', out: ['mkdir: missing operand'] },
    { line: 'touch', out: ['touch: missing operand'] },
    { line: 'touch ', out: ['touch: missing operand'] },
    { line: 'rm', out: ['rm: missing operand'] },
    { line: ' rm ', out: ['rm: missing operand'] },
    { line: 'ls', out: ['a.c b.c work'] },
  ])('"$line"', ({ line, out }) => {
    const { what, result } = enterLines(line);
    expect(result, what).toEqual(outcome([`${PROMPT}${line}`, ...out]));
  });

  test.each(['cd', 'cd  '])('"%s" goes back to root', (line) => {
    const { what, result } = enterLines('cd work', line);
    expect(result, what).toEqual(outcome([`${PROMPT}cd work`, `${WORK}${line}`]));
  });
});

describe('ls ignores leading options', () => {
  test.each([
    { line: 'ls -la', out: 'a.c b.c work' },
    { line: 'ls -l -a', out: 'a.c b.c work' },
    { line: 'ls -l work', out: 'main.c' },
    { line: 'ls  -l  -a  work', out: 'main.c' },
    { line: 'ls -l nope', out: 'ls: nope: No such file or directory' },
  ])('"$line"', ({ line, out }) => {
    const { what, result } = enterLines(line);
    expect(result, what).toEqual(outcome([`${PROMPT}${line}`, out]));
  });
});

describe('each command and its message is on its own line', () => {
  test.each([
    { line: 'mkdir a/b', out: 'mkdir: cannot create directory a/b' },
    { line: 'mkdir work', out: 'failed to create a new directory, directory exists' },
    { line: 'mkdir a.c', out: 'failed to create a new directory, directory exists' },
    { line: 'touch a/b', out: "Unable to create file: '/' cannot exists in a file name." },
    { line: 'rm /', out: 'rm: /: is not a file' },
    { line: 'cd nope/', out: 'cd: nope/: No such file or directory' },
  ])('"$line", then pwd', ({ line, out }) => {
    const { what, result } = enterLines(line, 'pwd');
    expect(result, what).toEqual(outcome([`${PROMPT}${line}`, out, `${PROMPT}pwd`, '/root']));
  });
});

test('after cd work/ the prompt and pwd have no extra slash, and cd .. goes to root', () => {
  const { what, result } = enterLines('cd work/', 'pwd', 'touch t.c', 'cd ..');
  expect(result, what).toEqual(
    outcome([`${PROMPT}cd work/`, `${WORK}pwd`, '/root/work', `${WORK}touch t.c`, `${WORK}cd ..`], {
      items: [...ITEMS, 'root/work/t.c'],
    })
  );
});
