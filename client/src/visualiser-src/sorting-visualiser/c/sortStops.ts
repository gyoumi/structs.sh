import { type CodeStop, codeStops } from '../../../Services/compiler/codeStops';
import { isOnlyClosingBrace } from '../../../Services/compiler/runCalls';
import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualOperation } from '../../../Services/debugger/wasm/visualSection';

/** The run's stops, without those on a line that only closes a block. */
export const sortStops = (run: OperationRun, operation: VisualOperation): CodeStop[] =>
  codeStops(run, operation).filter(({ text }) => !isOnlyClosingBrace(text));

/** The array elements the stop read, by index, in the order first read. */
export const elementsRead = ({ step }: CodeStop): readonly number[] => {
  const reads = step.array?.reads ?? [];
  if (reads.length === 0) {
    throw new Error(`${step.function} read no element of the array on line ${step.line}.`);
  }
  return reads;
};
