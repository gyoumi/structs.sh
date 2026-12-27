import { codeLines, isOnlyClosingBrace } from '../../../Services/compiler/runCalls';
import type { Step } from '../../../Services/debugger/wasm/recorder';
import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualOperation } from '../../../Services/debugger/wasm/visualSection';

/** A step on one of the lines the code panel shows, in whichever function and call. */
export type SortStop = { line: number; step: Step };

export const sortStops = (run: OperationRun, operation: VisualOperation): SortStop[] => {
  const lines = codeLines(operation);
  return run.steps.flatMap((step): SortStop[] => {
    const code = lines.get(step.line);
    if (code === undefined || isOnlyClosingBrace(code.text)) return [];
    return [{ line: code.line, step }];
  });
};

export const initialValues = (run: OperationRun): readonly number[] =>
  run.steps.find((step) => step.array !== undefined)?.array?.values ?? run.array ?? [];

/** The value of an int variable the stop has in scope. */
export const intVar = ({ step }: SortStop, name: string): number => {
  const value = step.variables[name]?.value;
  if (typeof value !== 'number') {
    throw new Error(`${step.function} has no int ${name} on line ${step.line}.`);
  }
  return value;
};

/** The array elements the stop read, by index, in the order first read. */
export const elementsRead = ({ step }: SortStop): readonly number[] => {
  const reads = step.array?.reads ?? [];
  if (reads.length === 0) {
    throw new Error(`${step.function} read no element of the array on line ${step.line}.`);
  }
  return reads;
};
