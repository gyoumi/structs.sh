import { isPausedLine, type Program, recordingOf, type TypedInput } from './sessionPrograms';

// What the page was sent in one run of wasmDebugger.orders.test.ts, and what was wrong with it.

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

type Run = {
  file: string;
  program: Program;
  input: TypedInput;
  output: string;
  steps: number;
  /** How many lines had been typed when the place it's paused was shown. */
  pausedShownAt: number | null;
  cutShort: Set<CutShort>;
};

/** Why a session may end before its program does. */
type CutShort = 'interrupted' | 'runner failed' | 'ran out of time';

type Stage =
  | { stage: 'nothing running' }
  | { stage: 'compiling'; run: Run }
  | { stage: 'in a session'; run: Run; typesSent: number }
  | { stage: 'closed' };

const END_MESSAGE = /\nThe program (?:finished|crashed|was stopped|could not be run)[^]*$/;

/** The messages a session cut short ends with. Any other says the program ran to its end. */
const CUT_SHORT_MESSAGES: [CutShort, RegExp][] = [
  ['interrupted', /\nThe program was stopped\.\n$/],
  ['runner failed', /\nThe program could not be run: [^]*$/],
  ['ran out of time', /\nThe program was stopped because it ran for too long[^]*$/],
];

const show = (value: unknown) => JSON.stringify(value);

/** The output of the program's first `steps` steps. */
const outputOf = (run: Run, steps: number) =>
  recordingOf(run.program, run.input)
    .steps.slice(0, steps)
    .map(({ output }) => output)
    .join('');

const wrongState = (run: Run, line: number): string | null => {
  const { steps, end } = recordingOf(run.program, run.input);
  if (isPausedLine(line)) {
    const paused = 'waitingForInput' in end ? end.at?.line : undefined;
    if (run.steps !== steps.length) return `paused after ${run.steps} of ${steps.length} steps`;
    if (run.pausedShownAt === run.input.lines.length) return `showed the pause on ${line} twice`;
    if (line !== paused) return `paused on line ${line}, but the program waits on ${paused}`;
  } else if (line !== run.steps + 1) return `showed step ${line} after step ${run.steps}`;
  else if (line > steps.length)
    return `showed step ${line}, but the program stops at ${steps.length}`;
  const before = isPausedLine(line) ? steps.length : line - 1;
  const expected = outputOf(run, before);
  return run.output === expected
    ? null
    : `on line ${line} the console had ${show(run.output)}, expected ${show(expected)}`;
};

const wrongEnd = (run: Run): string | null => {
  if (!END_MESSAGE.test(run.output)) return `ended without saying why: ${show(run.output)}`;
  const printed = run.output.replace(END_MESSAGE, '');
  const { steps } = recordingOf(run.program, run.input);
  const all = outputOf(run, steps.length);
  if (!all.startsWith(printed))
    return `printed ${show(printed)}, but the program prints ${show(all)}`;
  const reason = CUT_SHORT_MESSAGES.find(([, message]) => message.test(run.output))?.[0];
  if (reason)
    return run.cutShort.has(reason) ? null : `ended as if ${reason}, which never happened`;
  return run.steps === steps.length && printed === all
    ? null
    : `ran to its end after ${run.steps} of ${steps.length} steps, having printed ${show(printed)}`;
};

/** Whether the program has a step, with the input typed so far, that hasn't been shown. */
export const hasMoreToShow = (run: Run) =>
  run.steps < recordingOf(run.program, run.input).steps.length;

/** Follows what the page is sent, against what the programs do, and notes the first thing wrong. */
export const createSessionHistory = () => {
  const entries: Entry[] = [];
  let stage: Stage = { stage: 'nothing running' };
  let problem: string | null = null;
  let statesShown = 0;

  const check = (entry: Entry): string | null => {
    switch (entry.type) {
      case 'compile': {
        const { file, program } = entry;
        const input = { lines: [], eof: false };
        stage = {
          stage: 'compiling',
          run: {
            file,
            program,
            input,
            output: '',
            steps: 0,
            pausedShownAt: null,
            cutShort: new Set(),
          },
        };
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
      case 'compilerStatus':
        return stage.stage === 'closed' ? 'a compiler status arrived while closed' : null;
      case 'close':
        stage = { stage: 'closed' };
        return null;
      case 'sessionStarted':
        if (stage.stage !== 'compiling') return `a session started while ${stage.stage}`;
        if (!stage.run.program.compiles)
          return `${stage.run.file} doesn't compile, but its session started`;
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
        return stage.typesSent > 1 || stage.run.steps > 0
          ? 'the types were sent again, or late'
          : null;
      case 'state': {
        if (stage.stage !== 'in a session') return `a state arrived while ${stage.stage}`;
        statesShown += 1;
        const { run } = stage;
        if (entry.file !== run.file)
          return `a state of ${entry.file} arrived while running ${run.file}`;
        if (stage.typesSent !== 1) return 'a state arrived before the types';
        const wrong = wrongState(run, entry.line);
        if (isPausedLine(entry.line)) run.pausedShownAt = run.input.lines.length;
        else run.steps += 1;
        return wrong;
      }
      case 'output':
        if (stage.stage !== 'in a session')
          return `output arrived while ${stage.stage}: ${show(entry.text)}`;
        stage.run.output += entry.text;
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
      entries.push(entry);
      const found = check(entry);
      problem ??= found;
    },
    problem: () => problem,
    stage: () => stage.stage,
    statesShown: () => statesShown,
    linesTyped: () => entries.filter(({ type }) => type === 'input').length,
    /** The run whose session is going, if any. */
    running: () => (stage.stage === 'in a session' ? stage.run : null),
    /** Everything that happened, one line each. */
    describe: () =>
      entries
        .map(({ type, ...rest }) =>
          'program' in rest ? `  ${type} ${rest.file}` : `  ${type} ${show(rest)}`
        )
        .join('\n'),
  };
};
