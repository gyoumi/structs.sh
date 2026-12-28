import { describeEnd, describeFailure } from '../formatRecording';
import {
  describeProgram,
  isPausedLine,
  type Program,
  recordingOf,
  type TypedInput,
} from './sessionPrograms';

// What the page was sent in one order of wasmDebugger.orders.test.ts, and what was wrong with it.

type Entry =
  /** What the user did. */
  | { type: 'compile'; file: string; program: Program }
  | { type: 'input'; line: string }
  | { type: 'endOfFile' }
  | { type: 'interrupt' }
  | { type: 'close' }
  /** What happened to the worker running the program. */
  | { type: 'runner failed' }
  | { type: 'ran out of time' }
  /** What the page was sent. */
  | { type: 'compilerStatus' }
  | { type: 'sessionStarted' }
  | { type: 'compileError' }
  | { type: 'typeDeclaration' }
  | { type: 'state'; file: string; line: number }
  | { type: 'output'; text: string }
  | { type: 'sessionEnded' };

/** Why a session may end before its program does. */
type CutShort = 'interrupted' | 'runner failed' | 'ran out of time';

type Run = {
  file: string;
  program: Program;
  input: TypedInput;
  /** Each output the page was sent. The last one before the end says why it ended. */
  outputs: string[];
  steps: number;
  /** How many lines had been typed each time the place it's paused was shown. */
  pausesShownAt: number[];
  cutShort: Set<CutShort>;
};

type Stage =
  | { stage: 'nothing running' }
  | { stage: 'compiling'; run: Run }
  | { stage: 'in a session'; run: Run; typesSent: number }
  | { stage: 'closed' };

/** How the message of a session cut short starts. */
const CUT_SHORT_MESSAGES: [CutShort, string][] = [
  ['interrupted', describeFailure({ stopped: true })],
  ['runner failed', describeFailure({ error: '' }).trimEnd()],
  ['ran out of time', describeFailure({ timedOut: true })],
];

const show = (value: unknown) => JSON.stringify(value);

const recordingFor = (run: Run) => recordingOf(run.program, run.input);

/** What the program prints before its step number `steps + 1`. */
const outputOf = (run: Run, steps: number) => {
  const recording = recordingFor(run);
  const outputs = recording.steps.slice(0, steps).map(({ output }) => output);
  return [recording.outputBeforeFirstStep, ...outputs].join('');
};

const pauseOf = (run: Run) => {
  const { end } = recordingFor(run);
  return 'waitingForInput' in end ? end.at?.line : undefined;
};

const pauseShown = (run: Run) => run.pausesShownAt.includes(run.input.lines.length);

const wrongState = (run: Run, line: number): string | null => {
  const { steps } = recordingFor(run);
  if (isPausedLine(line)) {
    if (run.steps !== steps.length) return `paused after ${run.steps} of ${steps.length} steps`;
    if (line !== pauseOf(run)) return `paused on ${line}, but the program waits on ${pauseOf(run)}`;
    if (pauseShown(run)) return `showed the pause on ${line} twice`;
  } else if (line !== run.steps + 1) return `showed step ${line} after step ${run.steps}`;
  else if (line > steps.length) return `showed step ${line}, but there are only ${steps.length}`;
  const expected = outputOf(run, isPausedLine(line) ? steps.length : line - 1);
  const printed = run.outputs.join('');
  return printed === expected
    ? null
    : `on line ${line} the console had ${show(printed)}, expected ${show(expected)}`;
};

const wrongEnd = (run: Run): string | null => {
  const message = run.outputs.at(-1) ?? '';
  const printed = run.outputs.slice(0, -1).join('');
  const reason = CUT_SHORT_MESSAGES.find(([, start]) => message.startsWith(start))?.[0];
  if (reason) {
    if (!run.cutShort.has(reason)) return `ended as if ${reason}, which never happened`;
    const shown = outputOf(run, run.steps);
    return shown.startsWith(printed)
      ? null
      : `printed ${show(printed)}, but its ${run.steps} steps print ${show(shown)}`;
  }
  const { steps, end } = recordingFor(run);
  if ('waitingForInput' in end) return `ended with ${show(message)} while waiting for input`;
  if (message !== describeEnd(end)) return `ended with ${show(message)}, not ${show(end)}`;
  const all = outputOf(run, steps.length);
  return run.steps === steps.length && printed === all
    ? null
    : `ended after ${run.steps} of ${steps.length} steps, having printed ${show(printed)}`;
};

/** Whether stepping should show something, with the input typed so far. */
export const hasMoreToShow = (run: Run) =>
  run.steps < recordingFor(run).steps.length || (pauseOf(run) !== undefined && !pauseShown(run));

/** Follows what the page is sent, against what the programs do, and notes the first thing wrong. */
export const createSessionHistory = () => {
  const trace: string[] = [];
  let stage: Stage = { stage: 'nothing running' };
  let problem: string | null = null;
  let statesShown = 0;

  const check = (entry: Entry): string | null => {
    switch (entry.type) {
      case 'compile': {
        const { file, program } = entry;
        const input = { lines: [], eof: false };
        const nothingShown = {
          outputs: [],
          steps: 0,
          pausesShownAt: [],
          cutShort: new Set<never>(),
        };
        stage = { stage: 'compiling', run: { file, program, input, ...nothingShown } };
        return null;
      }
      case 'input':
        if (stage.stage === 'in a session' && !stage.run.input.eof)
          stage.run.input.lines.push(entry.line);
        return null;
      case 'endOfFile':
        if (stage.stage === 'in a session') stage.run.input.eof = true;
        return null;
      case 'interrupt':
        if (stage.stage === 'compiling') stage = { stage: 'nothing running' };
        if (stage.stage === 'in a session') stage.run.cutShort.add('interrupted');
        return null;
      case 'runner failed':
      case 'ran out of time':
        if (stage.stage === 'in a session') stage.run.cutShort.add(entry.type);
        return null;
      case 'close':
        stage = { stage: 'closed' };
        return null;
      case 'compilerStatus':
        return stage.stage === 'closed' ? 'a compiler status arrived while closed' : null;
      case 'sessionStarted':
        if (stage.stage !== 'compiling') return `a session started while ${stage.stage}`;
        if (!stage.run.program.compiles) return `${stage.run.file} started, but doesn't compile`;
        stage = { stage: 'in a session', run: stage.run, typesSent: 0 };
        return null;
      case 'compileError':
        if (stage.stage !== 'compiling') return `a compile error arrived while ${stage.stage}`;
        if (stage.run.program.compiles) return `${stage.run.file} compiles, but gave an error`;
        stage = { stage: 'nothing running' };
        return null;
      case 'typeDeclaration':
        if (stage.stage !== 'in a session') return `a type arrived while ${stage.stage}`;
        stage.typesSent += 1;
        return stage.typesSent > 1 || stage.run.steps > 0 ? 'the types came again, or late' : null;
      case 'state': {
        if (stage.stage !== 'in a session') return `a state arrived while ${stage.stage}`;
        statesShown += 1;
        const { run } = stage;
        if (entry.file !== run.file) return `a state of ${entry.file} arrived during ${run.file}`;
        if (stage.typesSent !== 1) return 'a state arrived before the types';
        const wrong = wrongState(run, entry.line);
        if (isPausedLine(entry.line)) run.pausesShownAt.push(run.input.lines.length);
        else run.steps += 1;
        return wrong;
      }
      case 'output':
        if (stage.stage !== 'in a session') return `output arrived while ${stage.stage}`;
        stage.run.outputs.push(entry.text);
        return null;
      case 'sessionEnded': {
        if (stage.stage !== 'in a session') return `a session ended while ${stage.stage}`;
        const { run } = stage;
        stage = { stage: 'nothing running' };
        return wrongEnd(run);
      }
      default:
        return entry satisfies never;
    }
  };

  return {
    add(entry: Entry) {
      const { type, ...rest } = entry;
      const details = 'program' in rest ? `${rest.file}: ${describeProgram(rest.program)}` : rest;
      const shown =
        typeof details === 'string' ? details : Object.values(details).map(show).join(' ');
      trace.push(`    ${type} ${shown}`.trimEnd());
      const found = check(entry);
      problem ??= found;
    },
    /** Adds what the test did to the trace, which `add` lists the results of. */
    note: (what: string) => trace.push(`  ${what}`),
    problem: () => problem,
    stage: () => stage.stage,
    statesShown: () => statesShown,
    /** The run whose session is going, if any. */
    running: () => (stage.stage === 'in a session' ? stage.run : null),
    trace: () => trace.join('\n'),
  };
};
