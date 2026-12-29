import type { DebugType } from './debugSection';
import type { Allocation, Visit } from './heap';
import { findInStarts } from './heapEntry';

/**
 * The structs remembered so far, by the start of the live allocation they're in
 * and then by address. Each stays in every step's heap until it's freed, even
 * when no variable reaches it any more. If its block shrinks so it no longer
 * fits, `whenCut` says whether to keep the largest struct it starts with that
 * does. A static variable can be out of date, so what only those have reached
 * may never have been there.
 */
export const createRememberedStructs = (
  types: DebugType[],
  allocationOf: (address: number) => Allocation | null,
  whenCut: 'keep start' | 'forget'
) => {
  const remembered = new Map<number, Map<number, Visit>>();

  return {
    remember(struct: Visit) {
      const allocation = allocationOf(struct.address);
      if (allocation === null) return;
      let structs = remembered.get(allocation.start);
      if (!structs) {
        structs = new Map();
        remembered.set(allocation.start, structs);
      }
      structs.set(struct.address, struct);
    },
    /**
     * Forgets a struct whose memory now holds a different one, but not another
     * struct remembered at the same address since, such as the one there now.
     */
    forget({ address, type }: Visit) {
      const allocation = allocationOf(address);
      const structs = allocation && remembered.get(allocation.start);
      if (structs?.get(address)?.type === type) structs.delete(address);
    },
    /** Each struct remembered. */
    roots: () => [...remembered.values()].flatMap((structs) => [...structs.values()]),
    freed(start: number) {
      remembered.delete(start);
    },
    reallocated(old: number, start: number, size: number) {
      const structs = remembered.get(old);
      const resizedInPlace = start === old;
      if (structs && resizedInPlace) {
        structs.forEach((struct, address) => {
          const fits = (index: number) => address + types[index].size <= start + size;
          if (fits(struct.type)) return;
          const largest = whenCut === 'keep start' ? findInStarts(types, struct, fits) : null;
          if (largest === null) structs.delete(address);
          else structs.set(address, { ...struct, type: largest });
        });
      } else {
        remembered.delete(old);
      }
    },
  };
};
