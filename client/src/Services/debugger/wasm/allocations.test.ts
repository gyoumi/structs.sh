import { describe, expect, it } from 'vitest';
import { createAllocations } from './allocations';

describe('createAllocations', () => {
  it('finds the block around an address inside it quickly, with 200,000 blocks', () => {
    // On an M-series Mac a binary search takes about 0.2 s here and a scan of
    // the blocks over 15 s, so the limit holds on a much slower CI runner too.
    const BLOCKS = 200_000;
    const LIMIT_MS = 5_000;
    const startOf = (block: number) => 4096 + block * 32;
    const { add, allocationOf } = createAllocations();
    for (let block = 0; block < BLOCKS; block += 1) add(startOf(block), 24);

    const deadline = performance.now() + LIMIT_MS;
    let found = 0;
    while (found < BLOCKS && performance.now() < deadline) {
      const block = allocationOf(startOf(found) + 4);
      if (block?.start !== startOf(found) || block.size !== 24) break;
      found += 1;
    }

    expect(
      found,
      `${BLOCKS} blocks of 24 bytes, looking up the address 4 bytes into each: blocks found, in order, within ${LIMIT_MS} ms`
    ).toBe(BLOCKS);
  });
});
