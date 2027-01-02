import { createAllocations } from './allocations';
import {
  createRecorder,
  RECORDING_SIZE_LIMIT_BYTES,
  RunEnd,
  STATEMENT_LIMIT,
  Step,
  TIME_LIMIT_MS,
} from './recorder';
import { runWasi } from './run';
import { type DebugSection, readDebugSection, TypeDeclaration } from './debugSection';
import { structDeclarations } from './structDeclarations';
import { readVisualSection, type VisualTree } from './visualSection';
import { treeOptions } from '../../compiler/findTrees';

export type { HeapEntry } from './heap';
export type { TypeDeclaration } from './debugSection';
export type { Variable } from './variables';
export type { RunEnd, Step } from './recorder';
export { RECORDING_SIZE_LIMIT_BYTES, STATEMENT_LIMIT, TIME_LIMIT_MS } from './recorder';

export type Recording = {
  steps: Step[];
  outputBeforeFirstStep: string;
  end: RunEnd;
  types: TypeDeclaration[];
};

const declareTypes = (debug: DebugSection, annotated: VisualTree | null): TypeDeclaration[] => {
  const trees = treeOptions(debug, annotated);
  return structDeclarations(debug).map((type) => {
    const tree = trees.get(type.typeName);
    return tree === undefined ? type : { ...type, tree };
  });
};

/**
 * Runs an instrumented program to the end and records its steps (see
 * createRecorder), from main at depth 0. A program that runs too many
 * statements, or for too long, is stopped, and its steps up to then are kept.
 */
export const recordRun = async (
  wasm: Uint8Array<ArrayBuffer>,
  {
    statementLimit = STATEMENT_LIMIT,
    timeLimitMs = TIME_LIMIT_MS,
    sizeLimit = RECORDING_SIZE_LIMIT_BYTES,
    input = { text: '', eof: false },
  }: {
    statementLimit?: number;
    timeLimitMs?: number;
    sizeLimit?: number;
    /** stdin: the text typed so far, and whether end-of-file was sent. */
    input?: { text: string; eof: boolean };
  } = {}
): Promise<Recording> => {
  const module = await WebAssembly.compile(wasm);
  const debug = readDebugSection(module);
  const recorder = createRecorder(
    debug,
    createAllocations(),
    { statementLimit, timeLimitMs, sizeLimit },
    { notesUnset: true }
  );

  let end: RunEnd;
  try {
    end = await runWasi(wasm, {
      input,
      onOutput: recorder.onOutput,
      onTrace: recorder.onTrace,
    });
  } catch (error) {
    end = recorder.stoppedBy(error);
  }

  return {
    steps: recorder.steps,
    outputBeforeFirstStep: recorder.outputBeforeFirstStep(),
    end,
    types: declareTypes(debug, readVisualSection(module)?.tree ?? null),
  };
};
