import type { Recording, RunEnd, Step } from '../wasm/recording';

// Made-up programs for wasmDebugger.orders.test.ts, and the recording each gives for the input typed.

type Statement = {
  prints: string;
  /** Reads a line, then prints it. 'in a call' pauses at a place that isn't a step. */
  reads: 'nothing' | 'a line' | 'a line in a call';
};

export type Program = {
  compiles: boolean;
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
  program.statements.every(({ prints, reads }, index) => {
    const step = stepAt(index + 1, prints);
    steps.push(step);
    if (reads === 'nothing') return true;
    const typed = lines.shift();
    if (typed === undefined && !input.eof) {
      const at = stepAt(PAUSED_IN_CALL + step.line);
      end = reads === 'a line' ? { waitingForInput: true } : { waitingForInput: true, at };
      return false;
    }
    step.output += `read ${typed ?? 'nothing'}\n`;
    return true;
  });
  return { steps, outputBeforeFirstStep: '', end, types: TYPES };
};
