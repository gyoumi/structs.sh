import type { HeapEntry } from './heap';
import type { Value } from './values';

const ESTIMATED_ENTRY_OVERHEAD_BYTES = 16;

/** JSON writes NaN and Infinity as null, and -0 as 0: keep them apart when comparing. */
const keepSpecialNumbers = (_key: string, value: unknown) => {
  if (typeof value !== 'number') return value;
  if (Object.is(value, -0)) return '-0';
  return Number.isFinite(value) ? value : String(value);
};

const hasSpecialNumber = (value: Value): boolean => {
  if (typeof value === 'number') return !Number.isFinite(value) || Object.is(value, -0);
  if (typeof value !== 'object' || value === null) return false;
  return Object.values(value).some(hasSpecialNumber);
};

/** An entry written so that two are the same only if everything in them is. */
const writeEntry = (entry: HeapEntry) => {
  // Calling keepSpecialNumbers for every field is slow, so only when there's one to keep.
  const special = Object.values(entry.value).some(({ value }) => hasSpecialNumber(value));
  return special ? JSON.stringify(entry, keepSpecialNumbers) : JSON.stringify(entry);
};

/**
 * Returns a function that takes each step's heap in turn and gives it back
 * with every entry that didn't change since the step before replaced by that
 * step's entry, along with roughly how many bytes it adds to the recording.
 */
export const createHeapSharing = () => {
  let previousHeap = new Map<string, { entry: HeapEntry; json: string }>();

  return (read: Record<string, HeapEntry>) => {
    let size = 0;
    const heap: Record<string, HeapEntry> = Object.create(null);
    const seen = new Map<string, { entry: HeapEntry; json: string }>();
    Object.entries(read).forEach(([address, entry]) => {
      const json = writeEntry(entry);
      size += address.length + ESTIMATED_ENTRY_OVERHEAD_BYTES;
      const before = previousHeap.get(address);
      if (before?.json === json) {
        heap[address] = before.entry;
        seen.set(address, before);
      } else {
        heap[address] = entry;
        seen.set(address, { entry, json });
        size += json.length;
      }
    });
    previousHeap = seen;
    return { heap, size };
  };
};
