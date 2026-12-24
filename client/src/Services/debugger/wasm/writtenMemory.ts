import type { Allocation } from './heap';

/** An allocation's size, and a 1 for each byte written, made at the first write. */
type Block = { size: number; writtenBytes: Uint8Array | null };

/** Which bytes of each live allocation have been written since it was made. */
export const createWrittenMemory = (allocationOf: (address: number) => Allocation | null) => {
  const blocks = new Map<number, Block>();
  let lastFreed: { start: number; block: Block } | null = null;

  const release = (start: number) => {
    const block = blocks.get(start);
    if (!block) return;
    blocks.delete(start);
    lastFreed = { start, block };
  };

  return {
    allocated(start: number, size: number) {
      blocks.set(start, { size, writtenBytes: null });
    },
    freed: release,
    /** A `realloc` that moves its memory frees the old allocation before it returns. */
    reallocated(old: number, start: number, size: number) {
      release(old);
      const before = lastFreed?.start === old ? lastFreed.block : null;
      const block: Block = { size, writtenBytes: null };
      if (before?.writtenBytes) {
        block.writtenBytes = new Uint8Array(size);
        block.writtenBytes.set(before.writtenBytes.subarray(0, size));
      }
      blocks.set(start, block);
    },
    written(address: number, size: number) {
      if (size === 0) return;
      const allocation = allocationOf(address);
      const block = allocation && blocks.get(allocation.start);
      if (!block) return;
      block.writtenBytes ??= new Uint8Array(block.size);
      const from = address - allocation.start;
      block.writtenBytes.fill(1, from, from + size);
    },
    /** Whether any of these bytes, all in one live allocation, has been written. */
    isWritten(address: number, size: number) {
      const allocation = allocationOf(address);
      const written = allocation && blocks.get(allocation.start)?.writtenBytes;
      if (!written) return false;
      const from = address - allocation.start;
      for (let at = from; at < from + size; at += 1) if (written[at] === 1) return true;
      return false;
    },
  };
};
