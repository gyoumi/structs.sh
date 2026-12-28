import { type CodeStop, codeStops, intVar } from '../../../Services/compiler/codeStops';
import { type ListNode, nodesFrom } from '../../../Services/compiler/listShape';
import { asKey } from '../../../Services/compiler/treeShape';
import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualList, VisualOperation } from '../../../Services/debugger/wasm/visualSection';
import type { ChainedTableStep, ChainStep } from './chainStep';

/** `push` only builds the table an operation starts from. */
export type ChainOperation = 'push' | 'insert' | 'search' | 'delete';

/** A stop in the C, with the chains as they are before its line runs. */
type ChainStop = { stop: CodeStop; chains: readonly (readonly ListNode[])[] };

const readChains = (stop: CodeStop, list: VisualList, root: string | null): ListNode[][] => {
  const firsts = root === null ? undefined : stop.step.heap[root]?.value.chains?.value;
  if (!Array.isArray(firsts)) {
    throw new Error(`The hash table has no chains on line ${stop.step.line}.`);
  }
  return firsts.map((first) => nodesFrom(stop.step.heap, list, asKey(first)));
};

const pointerVar = ({ step }: CodeStop, name: string): string | null =>
  asKey(step.variables[name]?.value);

/** The key and bucket of the operation, once `i` is set. */
const placeOf = ({ stop }: ChainStop) => ({
  key: intVar(stop, 'key'),
  bucket: intVar(stop, 'i'),
});

const positionOf = ({ stop, chains }: ChainStop, name: 'curr' | 'prev'): number =>
  chains[intVar(stop, 'i')].findIndex(({ key }) => key === pointerVar(stop, name));

/** A stop is from before its line runs, so `i` is set at the one after. */
const computeHash = ({ stop, chains }: ChainStop, next: ChainStop | undefined): ChainStep | null =>
  next === undefined
    ? null
    : {
        kind: 'computeHash',
        key: intVar(stop, 'key'),
        capacity: chains.length,
        index: intVar(next.stop, 'i'),
      };

/** The visit to the node `curr` is at, if it's at one. */
const visit = (at: ChainStop): ChainStep | null => {
  const { bucket } = placeOf(at);
  const position = positionOf(at, 'curr');
  return position < 0
    ? null
    : { kind: 'visit', bucket, position, key: at.chains[bucket][position].value };
};

const insertStep = (at: ChainStop, next: ChainStop | undefined): ChainStep | null => {
  switch (at.stop.line) {
    case 2:
      return computeHash(at, next);
    case 6:
      return visit(at);
    case 7:
      return { kind: 'alreadyPresent', ...placeOf(at), position: positionOf(at, 'curr') };
    case 14:
    case 16: {
      const place = placeOf(at);
      return { kind: 'append', ...place, position: at.chains[place.bucket].length };
    }
    default:
      return null;
  }
};

const searchStep = (at: ChainStop, next: ChainStop | undefined): ChainStep | null => {
  switch (at.stop.line) {
    case 2:
      return computeHash(at, next);
    case 5:
      return visit(at);
    case 6:
      return { kind: 'found', ...placeOf(at), position: positionOf(at, 'curr') };
    case 10:
      return { kind: 'notFound', ...placeOf(at) };
    default:
      return null;
  }
};

const deleteStep = (at: ChainStop, next: ChainStop | undefined): ChainStep | null => {
  // `prev` is NULL at the first node, which `positionOf` gives as -1.
  const afterPrev = () => positionOf(at, 'prev') + 1;
  switch (at.stop.line) {
    case 2:
      return computeHash(at, next);
    case 5:
      return visit(at);
    case 10:
      return { kind: 'notFound', ...placeOf(at) };
    case 13:
    case 15:
      return { kind: 'unlink', ...placeOf(at), position: afterPrev() };
    case 17:
      return { kind: 'free', ...placeOf(at), position: afterPrev() };
    default:
      return null;
  }
};

/** What the line does, or null when the page has no step for it. */
const stepOf = (
  operation: ChainOperation,
  at: ChainStop,
  next: ChainStop | undefined
): ChainStep | null => {
  switch (operation) {
    case 'push':
      return null;
    case 'insert':
      return insertStep(at, next);
    case 'search':
      return searchStep(at, next);
    case 'delete':
      return deleteStep(at, next);
    default:
      throw new Error(`separate_chaining.c has no steps for ${operation satisfies never}.`);
  }
};

/**
 * Turns a run of separate_chaining.c into the steps the hash table page shows, as section 28 of
 * docs/structs-compiler.md lists them.
 */
export const chainSteps = (
  run: OperationRun,
  operation: VisualOperation,
  list: VisualList
): ChainedTableStep[] => {
  if (!('returned' in run.end)) return [];
  const stops = codeStops(run, operation).map(
    (stop): ChainStop => ({ stop, chains: readChains(stop, list, run.root) })
  );
  return stops.flatMap((at, index): ChainedTableStep[] => {
    const next = stops.at(index + 1);
    const step = stepOf(operation.function as ChainOperation, at, next);
    if (step === null) return [];
    const { chains } = next ?? at;
    return [
      { ...step, line: at.stop.line, chains: chains.map((nodes) => nodes.map((n) => n.value)) },
    ];
  });
};
