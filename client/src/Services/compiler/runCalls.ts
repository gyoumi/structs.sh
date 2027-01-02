import type { Step } from '../debugger/wasm/recorder';
import type { VisualOperation } from '../debugger/wasm/visualSection';
import { asKey } from './treeShape';

/** One activation of the operation's function. */
export type Call = {
  /** The value of the operation's first parameter as the call starts, or null for NULL. */
  node: string | null;
  depth: number;
  caller: Call | null;
  stops: Stop[];
  /** The calls of the operation this call made, in order. */
  callees: Call[];
  /** The caller's first step once this call has returned, or the run's last step. */
  returnedTo: Step;
};

/** A step in the operation's own function, on a line that isn't only `}` or `return;`. */
export type Stop = {
  /** Its place among all the run's stops. */
  order: number;
  call: Call;
  /** The line of the operation's `code`, from 1. */
  line: number;
  /** That line's text, trimmed, without comments or what its strings say. */
  text: string;
  step: Step;
  /**
   * The state once the line has run, helpers it called included: the next step
   * in the operation's function, or the run's last step if there is none.
   */
  after: Step;
  /** Whether the call had already called the operation when it got here. */
  afterRecursing: boolean;
  /** The call of the operation this line made, if it made one. */
  callee: Call | null;
  /** The steps in the helpers this line called, in order. */
  helpers: Step[];
  /** What this line printed, helpers it called included. */
  output: string;
};

export const isOnlyClosingBrace = (text: string) => text === '}';
export const isBareReturn = (text: string) => /^return\s*;$/.test(text);

const COMMENT_OR_QUOTED =
  /\/\/(?:\\\r?\n|.)*|\/\*[\s\S]*?(?:\*\/|$)|(["'])(?:\\[\s\S]|(?!\1).)*\1/g;

/** The code with its comments and what its strings say taken out, and its lines kept. */
const codeOnly = (code: string) =>
  code.replace(COMMENT_OR_QUOTED, (removed: string, quote?: string) => {
    const lineBreaks = removed.replace(/[^\n]/g, '');
    return (quote ? quote + quote : ' ') + lineBreaks;
  });

const returnsValue = (text: string) => /\breturn\b(?!\s*;)/.test(text);

/** Whether the stop is its call's returning line: the last one, returning a value. */
export const isReturningLine = (stop: Stop) =>
  stop.call.stops.at(-1) === stop && returnsValue(stop.text);

/** The state once the line is done and, if it returns, the caller has stored what it returned. */
export const settledStep = (stop: Stop): Step =>
  isReturningLine(stop) ? stop.call.returnedTo : stop.after;

/** Each source line of the operation, with its line in `code` and its text there. */
export const codeLines = (operation: VisualOperation) => {
  const text = codeOnly(operation.code).split('\n');
  const bySourceLine = new Map<number, { line: number; text: string }>();
  operation.lines.forEach((source, index) => {
    if (!bySourceLine.has(source)) {
      bySourceLine.set(source, { line: index + 1, text: (text[index] ?? '').trim() });
    }
  });
  return bySourceLine;
};

/**
 * The run's calls of the operation and their stops, in the order the run made
 * them. `parameter` names the operation's first parameter.
 */
export const readCalls = (
  steps: Step[],
  operation: VisualOperation,
  parameter: string
): { calls: Call[]; stops: Stop[] } => {
  const lines = codeLines(operation);
  const calls: Call[] = [];
  const stops: Stop[] = [];
  const active: Call[] = [];
  const last = steps[steps.length - 1];
  let running: Omit<Stop, 'after'> | null = null;

  const finishRunning = (after: Step) => {
    if (running !== null) stops.push({ ...running, after });
    running = null;
  };

  const callAt = (step: Step) => {
    while ((active.at(-1)?.depth ?? -1) > step.depth) {
      active.pop()!.returnedTo = step;
    }
    const current = active.at(-1);
    if (current !== undefined && current.depth === step.depth) return current;
    const call: Call = {
      node: asKey(step.variables[parameter]?.value),
      depth: step.depth,
      caller: current ?? null,
      stops: [],
      callees: [],
      returnedTo: last,
    };
    call.caller?.callees.push(call);
    if (running !== null && running.call === call.caller && running.callee === null) {
      running.callee = call;
    }
    calls.push(call);
    active.push(call);
    return call;
  };

  steps.forEach((step) => {
    if (step.function !== operation.function) {
      if (running !== null) {
        running.output += step.output;
        running.helpers.push(step);
      }
      return;
    }
    const call = callAt(step);
    finishRunning(step);
    const code = lines.get(step.line);
    if (code === undefined || isOnlyClosingBrace(code.text) || isBareReturn(code.text)) return;
    running = {
      order: stops.length,
      call,
      line: code.line,
      text: code.text,
      step,
      afterRecursing: call.callees.length > 0,
      callee: null,
      helpers: [],
      output: step.output,
    };
  });
  if (last !== undefined) finishRunning(last);
  stops.forEach((stop) => stop.call.stops.push(stop));
  return { calls, stops };
};
