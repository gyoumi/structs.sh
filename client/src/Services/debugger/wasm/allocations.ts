import { partitionPoint } from './partitionPoint';
import { type Allocation, LOWEST_VALID_ADDRESS } from './heap';

export type Allocations = ReturnType<typeof createAllocations>;

/** The live allocations, starting with `initial` as [start, size] pairs. */
export const createAllocations = (initial: Iterable<[number, number]> = []) => {
  const allocations = new Map<number, number>(initial);
  const starts = [...allocations.keys()].sort((a, b) => a - b);
  const positionOf = (start: number) => partitionPoint(starts, (other) => other < start);

  const allocationOf = (address: number): Allocation | null => {
    if (address < LOWEST_VALID_ADDRESS) return null;
    const exact = allocations.get(address);
    if (exact !== undefined) return { start: address, size: exact };
    const startsAtOrBefore = partitionPoint(starts, (start) => start <= address);
    if (startsAtOrBefore === 0) return null;
    const start = starts[startsAtOrBefore - 1];
    const size = allocations.get(start)!;
    return address < start + size ? { start, size } : null;
  };

  return {
    allocationOf,
    add(start: number, size: number) {
      if (!allocations.has(start)) {
        if (start > (starts.at(-1) ?? -1)) starts.push(start);
        else starts.splice(positionOf(start), 0, start);
      }
      allocations.set(start, size);
    },
    remove(start: number) {
      if (!allocations.delete(start)) return;
      if (starts.at(-1) === start) starts.pop();
      else starts.splice(positionOf(start), 1);
    },
    /** Each live allocation, as [start, size]. */
    entries: (): [number, number][] => [...allocations],
  };
};
