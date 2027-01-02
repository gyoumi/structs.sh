import { describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT, program, record, stepsOf } from './__tests__/recordingTestKit';

// "No stop on a branch's closing brace" (step 4a in docs/structs-compiler.md).
// When a branch with an `else` ends, clang puts its jump over the `else` on the
// branch's closing `}`. Nothing of the user's runs there, so it isn't a step.
// The GDB recording e2e/fixtures/gdb-steps/bst.json has no such stop either.

/** `f`, whose body is `lines` from line 2, called by main with `argument`. */
const programOf = (lines: string[], argument: number) =>
  [
    'int f(int x) {',
    ...lines,
    '}',
    '',
    'int main(void) {',
    `    return f(${argument}) * 0;`,
    '}',
  ].join('\n');

/** The steps in f, as "line `text`". */
const stopsInF = async (lines: string[], argument: number, newline = '\n') => {
  const source = programOf(lines, argument);
  const recording = await record('branches.c', source.split('\n').join(newline));
  const text = source.split('\n');
  return {
    source,
    stops: recording.steps
      .filter((step) => step.function === 'f')
      .map((step) => `${step.line} \`${text[step.line - 1].trim()}\``),
  };
};

const IF_ELSE = [
  '    int r = 0;', // 2
  '    if (x > 0) {', // 3
  '        r = 1;', // 4
  '    } else {', // 5
  '        r = 2;', // 6
  '    }', // 7
  '    return r;', // 8
];

const IF_ELSE_IF = [
  '    int r = 0;', // 2
  '    if (x == 0) {', // 3
  '        r = 1;', // 4
  '    } else if (x == 1) {', // 5
  '        r = 2;', // 6
  '    } else {', // 7
  '        r = 3;', // 8
  '    }', // 9
  '    return r;', // 10
];

const NESTED = [
  '    int r = 0;', // 2
  '    if (x > 0) {', // 3
  '        if (x > 1) {', // 4
  '            r = 1;', // 5
  '        } else {', // 6
  '            r = 2;', // 7
  '        }', // 8
  '    } else {', // 9
  '        r = 3;', // 10
  '    }', // 11
  '    return r;', // 12
];

type Case = { name: string; lines: string[]; argument: number; stops: string[] };

const LEAVING_A_BRANCH: Case[] = [
  {
    name: 'an if with an else, taken',
    lines: IF_ELSE,
    argument: 1,
    stops: ['2 `int r = 0;`', '3 `if (x > 0) {`', '4 `r = 1;`', '8 `return r;`'],
  },
  {
    name: 'an if with an else, not taken',
    lines: IF_ELSE,
    argument: 0,
    stops: ['2 `int r = 0;`', '3 `if (x > 0) {`', '6 `r = 2;`', '8 `return r;`'],
  },
  {
    name: 'the first branch of if / else if / else: no stop on the else if it leaves',
    lines: IF_ELSE_IF,
    argument: 0,
    stops: ['2 `int r = 0;`', '3 `if (x == 0) {`', '4 `r = 1;`', '10 `return r;`'],
  },
  {
    name: 'the second branch: a stop on the else if whose condition is checked, none on the else',
    lines: IF_ELSE_IF,
    argument: 1,
    stops: [
      '2 `int r = 0;`',
      '3 `if (x == 0) {`',
      '5 `} else if (x == 1) {`',
      '6 `r = 2;`',
      '10 `return r;`',
    ],
  },
  {
    name: 'the last branch of if / else if / else',
    lines: IF_ELSE_IF,
    argument: 2,
    stops: [
      '2 `int r = 0;`',
      '3 `if (x == 0) {`',
      '5 `} else if (x == 1) {`',
      '8 `r = 3;`',
      '10 `return r;`',
    ],
  },
  {
    name: 'a branch inside a branch, both left at once',
    lines: NESTED,
    argument: 2,
    stops: [
      '2 `int r = 0;`',
      '3 `if (x > 0) {`',
      '4 `if (x > 1) {`',
      '5 `r = 1;`',
      '12 `return r;`',
    ],
  },
  {
    name: 'the else of a branch inside a branch',
    lines: NESTED,
    argument: 1,
    stops: [
      '2 `int r = 0;`',
      '3 `if (x > 0) {`',
      '4 `if (x > 1) {`',
      '7 `r = 2;`',
      '12 `return r;`',
    ],
  },
  {
    name: 'a closing brace on a line of its own, before else',
    lines: [
      '    int r = 0;', // 2
      '    if (x > 0)', // 3
      '    {', // 4
      '        r = 1;', // 5
      '    }', // 6
      '    else', // 7
      '    {', // 8
      '        r = 2;', // 9
      '    }', // 10
      '    return r;', // 11
    ],
    argument: 1,
    stops: ['2 `int r = 0;`', '3 `if (x > 0)`', '5 `r = 1;`', '11 `return r;`'],
  },
  {
    name: 'an empty branch',
    lines: [
      '    int r = 0;', // 2
      '    if (x > 0) {', // 3
      '    } else {', // 4
      '        r = 2;', // 5
      '    }', // 6
      '    return r;', // 7
    ],
    argument: 1,
    stops: ['2 `int r = 0;`', '3 `if (x > 0) {`', '7 `return r;`'],
  },
  {
    name: 'a branch in a loop, on every pass',
    lines: [
      '    int r = 0;', // 2
      '    while (r < x) {', // 3
      '        if (r < 9) {', // 4
      '            r++;', // 5
      '        } else {', // 6
      '            r += 2;', // 7
      '        }', // 8
      '    }', // 9
      '    return r;', // 10
    ],
    argument: 2,
    stops: [
      '2 `int r = 0;`',
      '3 `while (r < x) {`',
      '4 `if (r < 9) {`',
      '5 `r++;`',
      '3 `while (r < x) {`',
      '4 `if (r < 9) {`',
      '5 `r++;`',
      '3 `while (r < x) {`',
      '10 `return r;`',
    ],
  },
  {
    name: 'an if with an else, indented with tabs',
    lines: [
      '\tint r = 0;', // 2
      '\tif (x > 0) {', // 3
      '\t\tr = 1;', // 4
      '\t} else {', // 5
      '\t\tr = 2;', // 6
      '\t}', // 7
      '\treturn r;', // 8
    ],
    argument: 1,
    stops: ['2 `int r = 0;`', '3 `if (x > 0) {`', '4 `r = 1;`', '8 `return r;`'],
  },
  {
    // The line table counts columns in bytes, and é is two.
    name: 'a closing brace after a comment that isn’t ASCII',
    lines: [
      '    int r = 0;', // 2
      '    if (x > 0) {', // 3
      '        r = 1;', // 4
      '    /* ééééé */ } else {', // 5
      '        r = 2;', // 6
      '    }', // 7
      '    return r;', // 8
    ],
    argument: 1,
    stops: ['2 `int r = 0;`', '3 `if (x > 0) {`', '4 `r = 1;`', '8 `return r;`'],
  },
];

const JUMPS_THE_USER_WROTE: Case[] = [
  {
    name: 'break and continue',
    lines: [
      '    for (int i = 0; i < 9; i++) {', // 2
      '        if (i == 0) {', // 3
      '            continue;', // 4
      '        }', // 5
      '        if (i == 1) {', // 6
      '            break;', // 7
      '        }', // 8
      '    }', // 9
      '    return x;', // 10
    ],
    argument: 1,
    stops: [
      '2 `for (int i = 0; i < 9; i++) {`',
      '3 `if (i == 0) {`',
      '4 `continue;`',
      '2 `for (int i = 0; i < 9; i++) {`',
      '3 `if (i == 0) {`',
      '6 `if (i == 1) {`',
      '7 `break;`',
      '10 `return x;`',
    ],
  },
  {
    name: 'break in a branch with an else',
    lines: [
      '    while (x > 0) {', // 2
      '        if (x == 1) {', // 3
      '            break;', // 4
      '        } else {', // 5
      '            x--;', // 6
      '        }', // 7
      '    }', // 8
      '    return x;', // 9
    ],
    argument: 1,
    stops: ['2 `while (x > 0) {`', '3 `if (x == 1) {`', '4 `break;`', '9 `return x;`'],
  },
  {
    name: 'goto',
    lines: [
      '    if (x > 0) {', // 2
      '        goto out;', // 3
      '    }', // 4
      '    x = 5;', // 5
      'out:', // 6
      '    return x;', // 7
    ],
    argument: 1,
    stops: ['2 `if (x > 0) {`', '3 `goto out;`', '7 `return x;`'],
  },
  {
    name: 'break in a switch',
    lines: [
      '    switch (x) {', // 2
      '        case 1: {', // 3
      '            x = 4;', // 4
      '            break;', // 5
      '        }', // 6
      '        default:', // 7
      '            x = 5;', // 8
      '    }', // 9
      '    return x;', // 10
    ],
    argument: 1,
    stops: ['2 `switch (x) {`', '4 `x = 4;`', '5 `break;`', '10 `return x;`'],
  },
  {
    name: 'the condition of a do while, on its closing brace’s line',
    lines: [
      '    do {', // 2
      '        x--;', // 3
      '    } while (x > 0);', // 4
      '    return x;', // 5
    ],
    argument: 2,
    stops: [
      '3 `x--;`',
      '4 `} while (x > 0);`',
      '3 `x--;`',
      '4 `} while (x > 0);`',
      '5 `return x;`',
    ],
  },
];

describe('recordRun: leaving a branch that has an else', () => {
  it.each(LEAVING_A_BRANCH)(
    '$name',
    async ({ lines, argument, stops }) => {
      const run = await stopsInF(lines, argument);
      expect(
        run.stops,
        `f(${argument}): steps in f, with none on a closing } that only jumps over the else, in\n${run.source}`
      ).toEqual(stops);
    },
    CLANG_TIMEOUT
  );

  it(
    'in a file with Windows line endings',
    async () => {
      const run = await stopsInF(IF_ELSE, 1, '\r\n');
      expect(
        run.stops,
        `f(1), each line ending in \\r\\n: steps in f, with none on line 5, in\n${run.source}`
      ).toEqual(['2 `int r = 0;`', '3 `if (x > 0) {`', '4 `r = 1;`', '8 `return r;`']);
    },
    CLANG_TIMEOUT
  );

  it(
    'keeps what the branch’s last line printed on that line’s step',
    async () => {
      const recording = await record(
        'prints.c',
        [
          '#include <stdio.h>', // 1
          'int main(void) {', // 2
          '    int x = 1;', // 3
          '    if (x) {', // 4
          '        printf("in\\n");', // 5
          '    } else {', // 6
          '        printf("else\\n");', // 7
          '    }', // 8
          '    return 0;', // 9
          '}',
        ].join('\n')
      );
      expect(
        recording.steps.map((step) => [step.line, step.output]),
        'prints.c, whose branch prints on line 5: each step’s line and output, with no step on line 6'
      ).toEqual([
        [3, ''],
        [4, ''],
        [5, 'in\n'],
        [9, ''],
      ]);
    },
    CLANG_TIMEOUT
  );

  // The code after the else has no row of its own in the line table, so the jump
  // before it is all that says the program is on line 7.
  it(
    'shows a crash on the line it happens, when that code follows the else on its line',
    async () => {
      const source = [
        'int one(void) { return 1; }', // 1
        'int main(void) {', // 2
        '    int *p = 0;', // 3
        '    int x = 1;', // 4
        '    if (x) {', // 5
        '        one();', // 6
        '    } else { x = 2; } *p = 1;', // 7
        '    return 0;', // 8
        '}', // 9
      ].join('\n');
      const { steps, end } = await record('crash.c', source);
      expect(end, `how it ended, writing through NULL on line 7, in\n${source}`).toEqual({
        crashed: expect.stringContaining('NULL'),
      });
      expect(steps.at(-1)?.line, `the last step's line, where it crashed, in\n${source}`).toBe(7);
    },
    CLANG_TIMEOUT
  );

  it(
    'after a recursive call returns, in e2e/programs/bst.c',
    async () => {
      const steps = stepsOf(await record('bst.c', program('bst.c')));
      expect(
        steps.filter((step) => step === 'insert:19'),
        `bst.c: steps on line 19, \`} else {\`, among ${steps.join(' ')}`
      ).toEqual([]);
      expect(steps, 'bst.c: line 18, which inserts on the left, is still a step').toContain(
        'insert:18'
      );
    },
    CLANG_TIMEOUT
  );
});

describe('recordRun: jumps the user wrote keep their step', () => {
  it.each(JUMPS_THE_USER_WROTE)(
    '$name',
    async ({ lines, argument, stops }) => {
      const run = await stopsInF(lines, argument);
      expect(run.stops, `f(${argument}): steps in f, in\n${run.source}`).toEqual(stops);
    },
    CLANG_TIMEOUT
  );

  it.each(['while (1) {', 'for (;;) {'])(
    'stops an endless loop with nothing in it: %s',
    async (loop) => {
      const source = ['int main(void) {', `    ${loop}`, '    }', '}'].join('\n');
      const { end } = await record('endless.c', source, { statementLimit: 1000 });
      expect(end, `the run ends at the statement limit of 1000, in\n${source}`).toEqual({
        stepLimit: 1000,
      });
    },
    CLANG_TIMEOUT
  );

  // clang makes this a loop whose only row in the line table is the jump on
  // line 6, so that jump has to count towards the limit without being a step.
  it(
    'stops an endless loop that only jumps over an else',
    async () => {
      const source = [
        'int main(void) {', // 1
        '    int x = 1;', // 2
        '    if (x) {', // 3
        '    again:', // 4
        '        ;', // 5
        '    } else {', // 6
        '        x = 2;', // 7
        '    }', // 8
        '    goto again;', // 9
        '}', // 10
      ].join('\n');
      const { end, steps } = await record('again.c', source, { statementLimit: 1000 });
      expect(end, `the run ends at the statement limit of 1000, in\n${source}`).toEqual({
        stepLimit: 1000,
      });
      expect(
        steps.map((step) => step.line).filter((line) => line === 6),
        `steps on line 6, \`} else {\`, in\n${source}`
      ).toEqual([]);
    },
    CLANG_TIMEOUT
  );
});
