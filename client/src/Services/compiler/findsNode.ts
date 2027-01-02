import type { VisualTree } from '../debugger/wasm/visualSection';
import { changesNothing, type HeapChange } from './heapChange';
import type { Stop } from './runCalls';
import { asKey, isTreeNode, readNodes, type Side } from './treeShape';

type FindEffect =
  | { does: 'enter'; key: string; tone: 'outline' }
  | { does: 'walk'; from: string; side: Side; end: 'node' }
  | { does: 'pickOut'; key: string };

/**
 * Rule 9: finds a node through a helper that changes nothing. One step for each
 * node on the way down from the one the helper is given.
 */
export const finds = (stop: Stop, change: HeapChange, tree: VisualTree): FindEffect[][] => {
  const { step, after, callee, helpers } = stop;
  const start = asKey(Object.values(helpers[0]?.variables ?? {})[0]?.value);
  if (callee !== null || start === null || !changesNothing(change)) return [];
  const found = Object.entries(after.variables)
    .filter(([name, { value }]) => value !== step.variables[name]?.value)
    .map(([, { value }]) => asKey(value))
    .find((key) => key !== null && isTreeNode(after.heap[key], tree));
  if (found === undefined || found === null) return [];
  const nodes = [...readNodes(step.heap, tree).values()];
  const steps: FindEffect[][] = [[{ does: 'pickOut', key: found }]];
  let key = found;
  while (key !== start) {
    const below = key;
    const parent = nodes.find((node) => node.left === below || node.right === below);
    if (parent === undefined || steps.length > nodes.length) return [];
    const side = parent.left === below ? 'left' : 'right';
    steps.unshift([
      { does: 'enter', key: parent.key, tone: 'outline' },
      { does: 'walk', from: parent.key, side, end: 'node' },
    ]);
    key = parent.key;
  }
  return steps;
};
