import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Look } from './__tests__/programLooks';
import { sourceWithLooks } from './__tests__/programSource';
import { randomInput, randomProgram } from './__tests__/randomPrograms';
import { CLANG_TIMEOUT } from './__tests__/recordingTestKit';
import { readPrinted } from './__tests__/variablePrinting';
import { compileC } from './clang';
import { instrumentProgram } from './instrumenter';
import { recordRun } from './recording';
import { runWasi } from './run';

// The variables a step shows must be the ones the program has. Random C programs print their own
// variables, and the structs on the heap, all the way through. Runs each as compiled, without the
// debugger, and compares what it prints with what the debugger shows on the same lines.
// RANDOM_PROGRAMS=5000 tries that many new programs, instead of the same ones each time.
//
// The debugger gets these wrong so far, so they aren't checked. Fixing one makes this fail: then add
// it to what the programs print, in statementSource.ts or programSource.ts.
// - It doesn't list a struct passed by value, or a variable-length array.
// - It lists clang's own variable for a variable-length array's size.
// - It rounds whole numbers past 2 ** 53, so they're compared once rounded.

const SAME_PROGRAMS = {
  numRuns: 100,
  seed: 316,
  // Leaves time to report the smallest failure found so far.
  interruptAfterTimeLimit: CLANG_TIMEOUT * 0.75,
  markInterruptAsFailure: true,
};
const newPrograms = Number(process.env.RANDOM_PROGRAMS);
const PROGRAMS = newPrograms > 0 ? { numRuns: newPrograms } : SAME_PROGRAMS;
const TIMEOUT_MS = newPrograms > 0 ? 0 : CLANG_TIMEOUT;

type Input = { text: string; eof: boolean };
type Seen = { function: string; look: number; variables: object; heap: object };

/** What the program prints itself, however it ends. */
const printedBy = async (
  wasm: Uint8Array<ArrayBuffer>,
  input: Input,
  looks: Look[]
): Promise<Seen[]> => {
  let output = '';
  const onOutput = (text: string) => {
    output += text;
  };
  await runWasi(wasm, { onOutput, input }).catch(() => {});
  return readPrinted(output).map((seen) => ({ ...seen, function: looks[seen.look].function }));
};

/** What the debugger shows on the lines where the program prints, as "\\n@<look> ". */
const shownBy = async (
  wasm: Uint8Array<ArrayBuffer>,
  input: Input,
  source: string
): Promise<Seen[]> => {
  const noLimits = { statementLimit: Infinity, timeLimitMs: Infinity, sizeLimit: Infinity };
  const { steps } = await recordRun(await instrumentProgram(wasm), { input, ...noLimits });
  const lookOn = source.split('\n').map((line) => /\\n@(\d+) /.exec(line)?.[1]);
  return steps.flatMap(({ line, ...step }) => {
    const look = lookOn[line - 1];
    return look === undefined ? [] : [{ ...step, look: Number(look) }];
  });
};

/** Clang's own variable for the size of a variable-length array, which the debugger lists. */
const isFromClang = (name: string) => name.startsWith('__vla_expr');

/** Without the variables that are only declared further down: they may be shown, as garbage. */
const comparable = ({ function: name, look, variables, heap }: Seen, looks: Look[]) => {
  const isSet = looks[look].isSet();
  const kept = Object.entries(variables).filter(
    ([variable]) => isSet[variable] !== false && !isFromClang(variable)
  );
  return { function: name, look, variables: Object.fromEntries(kept), heap };
};

describe('a recorded step', () => {
  it(
    'shows the variables and the heap as the program itself prints them',
    async () => {
      await fc.assert(
        fc.asyncProperty(randomProgram, randomInput, async (program, input) => {
          const { source, looks } = sourceWithLooks(program);
          const compiled = await compileC('main.c', source);
          if (!compiled.ok) throw new Error(`doesn't compile: ${compiled.errors}\n${source}`);
          const [printed, shown] = [
            await printedBy(compiled.wasm, input, looks),
            await shownBy(compiled.wasm, input, source),
          ];
          const given = `given ${JSON.stringify(input)}`;
          shown.slice(0, printed.length).forEach((seen, i) => {
            expect(
              comparable(seen, looks),
              `${given}, shown against printed at the line with @${seen.look} of:\n${source}`
            ).toEqual(comparable(printed[i], looks));
          });
          expect(shown.length, `${given}, times its variables were shown, of:\n${source}`).toBe(
            printed.length
          );
        }),
        PROGRAMS
      );
    },
    TIMEOUT_MS
  );
});
