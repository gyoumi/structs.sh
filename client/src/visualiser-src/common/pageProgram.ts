import {
  openSession,
  type OperationEnd,
  type OperationRun,
  type Session,
} from '../../Services/debugger/wasm/session';
import type { VisualOperation, VisualSection } from '../../Services/debugger/wasm/visualSection';

/** The C a visualiser page runs, on whatever structure the page has drawn. */
export type PageProgram<Operation extends string, Step> = {
  /** The operation's C, as the code panel shows it. */
  code(operation: Operation): string;
  /** Runs `operation` on the structure that holds `values`. */
  run(operation: Operation, values: number[], ...args: number[]): Step[];
  /** Whether recording `operation` on that structure reaches a limit, so `run` would throw. */
  isTooLong(operation: Operation, values: number[], ...args: number[]): boolean;
};

type LimitReached = Exclude<OperationEnd, { returned: true } | { crashed: string }>;

type Recording<Step> =
  | { status: 'complete'; steps: Step[] }
  | { status: 'tooLong'; end: LimitReached };

type StepsOf<Step> = (run: OperationRun, operation: VisualOperation) => Step[];

type PageSource<Operation extends string, Step> = {
  /** The C file's name, for errors. */
  file: string;
  wasm: Uint8Array<ArrayBuffer>;
  /** The operations, with their arguments, that build the structure holding `values` from an empty one. */
  build(values: number[]): [Operation, ...number[]][];
  /** How to read this program's runs. Throws if it doesn't have the annotations that takes. */
  stepsFor(visual: VisualSection): StepsOf<Step>;
};

const programOf = <Operation extends string, Step>(
  { file, build }: PageSource<Operation, Step>,
  session: Session,
  stepsOf: StepsOf<Step>
): PageProgram<Operation, Step> => {
  const empty = session.snapshot();
  const operationOf = (operation: Operation) => {
    const found = session.visual.operations.find(({ function: name }) => name === operation);
    if (!found) throw new Error(`${file} has no ${operation} operation.`);
    return found;
  };
  const notReturned = (operation: Operation, end: OperationEnd) =>
    new Error(`${file}'s ${operation} didn't return: ${JSON.stringify(end)}`);

  const record = (operation: Operation, values: number[], args: number[]): Recording<Step> => {
    const visual = operationOf(operation);
    session.restore(empty);
    build(values).forEach(([step, ...given]) => {
      const end = session.apply(step, ...given);
      if (!('returned' in end)) throw notReturned(step, end);
    });
    const run = session.call(operation, ...args);
    if ('returned' in run.end) return { status: 'complete', steps: stepsOf(run, visual) };
    if ('crashed' in run.end) throw notReturned(operation, run.end);
    return { status: 'tooLong', end: run.end };
  };

  let last: { call: string; recording: Recording<Step> } | null = null;
  /** Records the call, unless it's the one recorded last: from an empty structure, it would be the same. */
  const recordingOf = (operation: Operation, values: number[], args: number[]) => {
    const call = JSON.stringify([operation, values, args]);
    if (last?.call !== call) last = { call, recording: record(operation, values, args) };
    return last.recording;
  };

  return {
    code: (operation) => operationOf(operation).code,
    run(operation, values, ...args) {
      const recording = recordingOf(operation, values, args);
      if (recording.status === 'tooLong') throw notReturned(operation, recording.end);
      return recording.steps;
    },
    isTooLong: (operation, values, ...args) =>
      recordingOf(operation, values, args).status === 'tooLong',
  };
};

/** Gives a function that opens the program the first time it's called. It throws if the browser can't, and the next call tries again. */
export const pageProgram = <Operation extends string, Step>(
  source: PageSource<Operation, Step>
): (() => PageProgram<Operation, Step>) => {
  let program: PageProgram<Operation, Step> | null = null;
  return () => {
    if (program === null) {
      const session = openSession(source.wasm);
      program = programOf(source, session, source.stepsFor(session.visual));
    }
    return program;
  };
};

/** What the page says when the browser can't open its C, or an empty string once it's open. */
export const refusalToOpen = (open: () => unknown): string => {
  try {
    open();
    return '';
  } catch (error) {
    console.error(error);
    return 'Couldn’t load the C code. Try again.';
  }
};
