import type { Recording, RunEnd, Step } from '../wasm/recording';

// Made-up programs for wasmDebugger.orders.test.ts, and the recording each gives for the input typed.

type Statement = {
  prints: string;
  /** How many lines it reads, printing each one. */
  reads: 0 | 1 | 2;
  /** Whether it reads in a call, so waiting there pauses at a place that isn't a step. */
  inCall: boolean;
};

export type Program = {
  compiles: boolean;
  printsBeforeFirstStep: string;
  statements: Statement[];
  end: Extract<RunEnd, { exitCode: number } | { crashed: string } | { stepLimit: number }>;
};

export type TypedInput = { lines: string[]; eof: boolean };

const TYPES: Recording['types'] = [{ typeName: 'struct node', fields: [] }];

const PAUSED_IN_CALL = 1_000;

const stepAt = (line: number, output = ''): Step => ({
  function: 'main',
  line,
  depth: 0,
  output,
  variables: {},
  heap: {},
});

/** Whether a line is where a program paused in a call, rather than one of its steps. */
export const isPausedLine = (line: number) => line > PAUSED_IN_CALL;

/** What recording `program` gives with `input`: its nth statement is on line n. */
export const recordingOf = (program: Program, input: TypedInput): Recording => {
  const lines = [...input.lines];
  const steps: Step[] = [];
  let { end }: { end: RunEnd } = program;
  program.statements.every(({ prints, reads, inCall }, index) => {
    const step = stepAt(index + 1, prints);
    steps.push(step);
    const read = lines.splice(0, reads);
    step.output += read.map((line) => `read ${line}\n`).join('');
    if (read.length === reads) return true;
    if (input.eof) {
      step.output += 'read nothing\n';
      return true;
    }
    end = inCall
      ? { waitingForInput: true, at: stepAt(PAUSED_IN_CALL + step.line) }
      : { waitingForInput: true };
    return false;
  });
  return { steps, outputBeforeFirstStep: program.printsBeforeFirstStep, end, types: TYPES };
};

/** The program in a few words, such as `prints "a"; reads 1; then {"exitCode":0}`. */
export const describeProgram = (program: Program) => {
  if (!program.compiles) return "doesn't compile";
  const { printsBeforeFirstStep: first, statements, end } = program;
  return [
    ...(first ? [`first prints ${JSON.stringify(first)}`] : []),
    ...statements.map(({ prints, reads, inCall }, i) => {
      const reading = reads ? `, reads ${reads}${inCall ? ' in a call' : ''}` : '';
      return `line ${i + 1} prints ${JSON.stringify(prints)}${reading}`;
    }),
    `then ${JSON.stringify(end)}`,
  ].join('; ');
};
