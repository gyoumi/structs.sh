import { describe, expect, it } from 'vitest';
import { drawLists } from './drawLists';
import { faultsOf } from './__tests__/listProperties';
import { describeMade, type MadeNode, madeState, NODE_ANNOTATION } from './__tests__/listsTestKit';

// drawLists on every way to link up to 5 nodes whose lists end
// (docs/structs-compiler.md, section 17). The drawing before this one put
// nodes on top of each other when several shared a next (finding B40 in
// docs/bombadil-findings.md), which a random graph rarely reaches.

/** A heap as each node's next, by position: [2, 2, null] is nodes 0 and 1 pointing at 2, the end. */
type Nexts = readonly (number | null)[];

const addressOf = (i: number) => `0x${(0x10280 + 0x10 * i).toString(16)}`;

const nodesOf = (nexts: Nexts): MadeNode[] =>
  nexts.map((next, i) => ({
    at: addressOf(i),
    value: i,
    next: next === null ? '0x0' : addressOf(next),
  }));

/** Whether following next from every node ends. */
const ends = (nexts: Nexts) =>
  nexts.every((next) => {
    let at = next;
    for (let steps = 0; at !== null && steps < nexts.length; steps += 1) at = nexts[at];
    return at === null;
  });

/** Every heap of `size` nodes whose lists all end. */
const heapsOf = (size: number): Nexts[] => {
  const choices = [null, ...Array.from({ length: size }, (_, i) => i)];
  const extended = (heaps: Nexts[]) =>
    heaps.flatMap((heap) => choices.map((next): Nexts => [...heap, next]));
  return Array.from({ length: size }).reduce<Nexts[]>(extended, [[]]).filter(ends);
};

const faultsIn = (nexts: Nexts): string[] => {
  const nodes = nodesOf(nexts);
  const state = madeState(nodes);
  const found = faultsOf(state, NODE_ANNOTATION, drawLists(state, NODE_ANNOTATION));
  return found.length === 0 ? [] : [`${describeMade(nodes)}\n    ${found.join('\n    ')}`];
};

describe('drawLists on small heaps', () => {
  it.each([
    ['two lists sharing a tail, and a list of two below', [2, 2, null, 4, null]],
    ['three nodes sharing a next, and a list of two below', [3, 3, 3, null, 5, null]],
    ['six nodes sharing a next', [6, 6, 6, 6, 6, 6, null]],
    ['two nodes on each of two nodes on one', [4, 4, 5, 5, 6, 6, null, 8, null]],
  ] as [string, Nexts][])('keeps every promise of section 17: %s', (what, nexts) => {
    expect(faultsIn(nexts), `${what}: promises broken`).toEqual([]);
  });

  it('keeps every promise of section 17 in every heap of up to 5 nodes whose lists end', () => {
    const heaps = [1, 2, 3, 4, 5].flatMap(heapsOf);
    // (n + 1)^(n - 1) for each size n: the check that heapsOf misses none.
    expect(heaps.length, 'heaps of 1 to 5 nodes whose lists all end').toBe(1 + 3 + 16 + 125 + 1296);
    const faults = heaps.flatMap(faultsIn);
    expect(
      faults.slice(0, 5),
      `${faults.length} of ${heaps.length} heaps break a promise (first 5 shown)`
    ).toEqual([]);
  });
});
