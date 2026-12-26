import type { VisualTree } from '../debugger/wasm/visualSection';
import type { HeapChange } from './heapChange';
import { type Call, isReturningLine, type Stop } from './runCalls';
import { asKey, isTreeNode } from './treeShape';

/** What a call shows as it goes on after recursing, on the way back up to the root. */
export type WayBackUpEffect = { does: 'pickOut'; key: string } | { does: 'leave'; key: string };

/** An `if` whose body starts on a later line. */
const IF = /^(?:\}\s*)?(?:else\s+)?if\b.*[){]$/;

/** The node a line passes to the first helper it calls, or null if it passes none. */
const helperNode = ({ helpers, step }: Stop, tree: VisualTree) => {
  const [first] = Object.values(helpers[0]?.variables ?? {});
  const key = asKey(first?.value);
  return key !== null && isTreeNode(step.heap[key], tree) ? key : null;
};

/**
 * Whether a call that recursed looks back at its node before it returns: a line
 * that doesn't recurse again calls a helper that creates nothing.
 */
const looksBack = ({ stops }: Call, changes: HeapChange[]) => {
  const last = stops.at(-1);
  return (
    last !== undefined &&
    isReturningLine(last) &&
    stops.some(
      ({ order, afterRecursing, callee, helpers }) =>
        order !== last.order &&
        afterRecursing &&
        callee === null &&
        helpers.length > 0 &&
        changes[order].created.length === 0
    )
  );
};

/**
 * Rule 10: looks back on the way up. A test that holds, so C goes on to the
 * very next line, picks out the node that line moves, or the call's own if it
 * moves none. Returning without a move leaves the call's node.
 */
export const wayBackUp = (
  stop: Stop,
  tree: VisualTree,
  changes: HeapChange[]
): WayBackUpEffect[] => {
  const { call, line, text, afterRecursing } = stop;
  if (call.node === null || !afterRecursing || !looksBack(call, changes)) return [];
  const moves = ({ order }: Stop) => changes[order].links.length > 0;
  if (isReturningLine(stop)) return moves(stop) ? [] : [{ does: 'leave', key: call.node }];
  const next = call.stops[call.stops.indexOf(stop) + 1];
  if (!IF.test(text) || next?.line !== line + 1) return [];
  const moved = moves(next) ? helperNode(next, tree) : null;
  return [{ does: 'pickOut', key: moved ?? call.node }];
};
