import { describe, expect, it } from 'vitest';
import { createAllocations } from './allocations';

describe('createAllocations', () => {
  it('finds the block around an address inside it quickly, with 200,000 blocks', () => {
    // On an M-series Mac a binary search takes about 0.2 s here and a scan of
    // the blocks about 15 s, so the limit holds on a much slower CI runner too.
    const BLOCKS = 200_000;
    const LIMIT_MS = 5_000;
    const startOf = (block: number) => 4096 + block * 32;
    const { add, allocationOf } = createAllocations();

    for (let block = BLOCKS - 1; block >= 0; block -= 1) add(startOf(block), 24);
    // Only the lookups are timed. Adding last to first moves every block already there, which took up
    // to 6 s in CI; malloc mostly hands out rising addresses, which go on the end.
    const deadline = performance.now() + LIMIT_MS;
    let found = 0;
    let wrong: string | null = null;
    while (found < BLOCKS && !wrong && performance.now() < deadline) {
      const block = allocationOf(startOf(found) + 4);
      if (block?.start === startOf(found) && block.size === 24) found += 1;
      else wrong = `address ${startOf(found) + 4} gave ${JSON.stringify(block)}`;
    }

    const what = `${BLOCKS} blocks of 24 bytes, every 32 bytes from 4096, added last to first, looking up the address 4 bytes into each`;
    expect(wrong, `${what}: the first lookup that didn't give the block around it`).toBeNull();
    expect(found, `${what}: blocks found within ${LIMIT_MS} ms of the last add`).toBe(BLOCKS);
  });
});
