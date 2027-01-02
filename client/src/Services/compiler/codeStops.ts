import type { Step } from '../debugger/wasm/recorder';
import type { OperationRun } from '../debugger/wasm/session';
import type { VisualOperation } from '../debugger/wasm/visualSection';
import { codeLines } from './runCalls';

/** A step on one of the lines the code panel shows, in whichever function and call. */
export type CodeStop = {
  /** The line of the operation's `code`, from 1. */
  line: number;
  /** That line's text, trimmed and without comments. */
  text: string;
  step: Step;
};

export const codeStops = (run: OperationRun, operation: VisualOperation): CodeStop[] => {
  const lines = codeLines(operation);
  return run.steps.flatMap((step): CodeStop[] => {
    const code = lines.get(step.line);
    return code === undefined ? [] : [{ ...code, step }];
  });
};

/** The value of an int variable the stop has in scope. */
export const intVar = ({ step }: CodeStop, name: string): number => {
  const value = step.variables[name]?.value;
  if (typeof value !== 'number') {
    throw new Error(`${step.function} has no int ${name} on line ${step.line}.`);
  }
  return value;
};
