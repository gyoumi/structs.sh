import { describe, expect, it } from 'vitest';
import { Recording } from './recording';
import { CLANG_TIMEOUT, record } from './__tests__/recordingTestKit';

// A function nothing calls is left out of the program by the linker, but its
// debug info stays, at an address that says "no code". The steps of the code
// that does run must still be in the functions they're in, with their own
// variables: the same steps as the program has without the unused function.

/** The code that runs: main calls twice. */
const twice = [
  'int twice(int number) {',
  '    int result = number * 2;',
  '    return result;',
  '}',
];
const main = ['int main(void) {', '    int answer = twice(21);', '    return answer - 42;', '}'];

/** `void <name>(void)` that sets two locals and then runs `wrong = other + wrong;` `times` times. */
const unused = (name: string, times: number) => [
  `void ${name}(void) {`,
  '    int wrong = 1;',
  '    int other = 2;',
  ...Array.from({ length: times }, () => '    wrong = other + wrong;'),
  '}',
];

/** An unused function with a nested block that declares its own variables. */
const unusedWithBlock = [
  'void never_called(void) {',
  '    int wrong = 1;',
  '    for (int i = 0; i < 3; i++) {',
  '        int inner = wrong * i;',
  '        int deeper = inner + 1;',
  ...Array.from({ length: 10 }, () => '        wrong = inner + deeper;'),
  '    }',
  '}',
];

/** Two unused functions with parameters, one calling the other. */
const unusedWithParameters = [
  'int unused_helper(int left, int right) {',
  '    int product = left * right;',
  ...Array.from({ length: 10 }, () => '    product = product + left;'),
  '    return product;',
  '}',
  'int unused_caller(int first, int second) {',
  '    int sum = unused_helper(first, second) + second;',
  ...Array.from({ length: 10 }, () => '    sum = sum + first;'),
  '    return sum;',
  '}',
];

const join = (...parts: string[][]) => parts.flat().join('\n');

/**
 * Each step as `<depth> <function> "<its line's text>" {variables}`, so steps
 * compare across programs whose line numbers differ.
 */
const describeSteps = (recording: Recording, source: string) => {
  const lines = source.split('\n');
  return recording.steps.map((step) => {
    const variables = Object.entries(step.variables).map(
      ([name, variable]) => `${variable.typeName} ${name}=${JSON.stringify(variable.value)}`
    );
    const text = lines[step.line - 1]?.trim() ?? `<no line ${step.line}>`;
    return `${step.depth} ${step.function} "${text}" {${variables.join(', ')}}`;
  });
};

/** The steps of `source`, which has unused functions, and of `without`, which doesn't. */
const stepsWithAndWithout = async (source: string, without: string) => {
  const withUnused = await record('unused.c', source);
  const withoutUnused = await record('used.c', without);
  return {
    actual: describeSteps(withUnused, source),
    expected: describeSteps(withoutUnused, without),
  };
};

const usedOnly = join(twice, main);

const cases: { name: string; source: string }[] = [
  {
    name: 'a 5-line unused function before the code that runs',
    source: join(unused('never_called', 5), twice, main),
  },
  {
    name: 'a 20-line unused function before the code that runs',
    source: join(unused('never_called', 20), twice, main),
  },
  {
    name: 'two unused functions, with used ones between and after',
    source: join(unused('never_called', 20), twice, unused('also_never_called', 20), main),
  },
  {
    name: 'an unused function whose nested block declares its own variables',
    source: join(unusedWithBlock, twice, main),
  },
  {
    name: 'an unused function with parameters that calls another unused function',
    source: join(unusedWithParameters, twice, main),
  },
  {
    // This one is right already; it guards the order the linker keeps.
    name: 'an unused function after main',
    source: join(twice, main, unused('never_called', 20)),
  },
];

describe('recordRun: functions nothing calls', () => {
  it.each(cases)(
    '$name: each step has the function, line and variables it has without it',
    async ({ name, source }) => {
      const { actual, expected } = await stepsWithAndWithout(source, usedOnly);
      expect(
        actual,
        `${name}:\n${source}\n\nsteps as "depth function "line" {variables}", against the same program without the unused functions`
      ).toEqual(expected);
    },
    CLANG_TIMEOUT
  );

  it(
    'never names an unused function in a step, nor shows its variables',
    async () => {
      const source = join(unused('never_called', 20), twice, main);
      const recording = await record('unused.c', source);
      const firstLineOfTwice = source.split('\n').indexOf('    int result = number * 2;') + 1;
      const steps = recording.steps.map(
        (step) => `${step.function}:${step.line} {${Object.keys(step.variables).join(', ')}}`
      );

      expect(
        steps.filter((step) => step.startsWith('never_called:')),
        `${source}\n\nsteps in never_called, which nothing calls; all steps: ${steps.join(' | ')}`
      ).toEqual([]);
      expect(
        steps.filter((step) => /\b(wrong|other)\b/.test(step)),
        `${source}\n\nsteps showing never_called's locals wrong or other; all steps: ${steps.join(' | ')}`
      ).toEqual([]);
      expect(
        steps.find((step) => step.startsWith('twice:')),
        `${source}\n\nthe first step in twice, with its variables; all steps: ${steps.join(' | ')}`
      ).toBe(`twice:${firstLineOfTwice} {number, result}`);
    },
    CLANG_TIMEOUT
  );
});
