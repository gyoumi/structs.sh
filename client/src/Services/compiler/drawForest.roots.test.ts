import { describe, expect, it } from 'vitest';
import { checkDrawing, heapOf, type HandNode } from './__tests__/forestTestKit';

// drawForest's roots, cycles and order of trees on hand-written heaps
// (docs/structs-compiler.md, section 10): which root takes a node two roots
// reach, where a cycle's root is, and which tree comes first. Each heap is
// [address, value, left, right] with 0 for NULL, and each drawing was worked
// out by hand from the spec.

const drawn = (
  input: string,
  behaviour: string,
  nodes: HandNode[],
  expected: { nodes: string; edges: string }
) => checkDrawing(input, behaviour, heapOf(nodes), expected);

describe('drawForest counts what a root reaches before any node is taken', () => {
  it('a root that reached more before the first tree took its nodes still goes first', () => {
    const check = drawn(
      '1 left → 2, right → 4; 2 left → 3; 4 left → 5; 6 left → 4, right → 7; 8 left → 9, right → 7 (node n at 0x1000·n)',
      'roots 1, 6 and 8 reach 5, 4 and 3 nodes. 1 takes 1, 2, 3, 4, 5. 6 goes next, as it reached 4, and takes 7; counted again among untaken nodes it would reach 2 to 8’s 3, and 8 would take 7',
      [
        [0x1000, 1, 0x2000, 0x4000],
        [0x2000, 2, 0x3000, 0],
        [0x3000, 3, 0, 0],
        [0x4000, 4, 0x5000, 0],
        [0x5000, 5, 0, 0],
        [0x6000, 6, 0x4000, 0x7000],
        [0x7000, 7, 0, 0],
        [0x8000, 8, 0x9000, 0x7000],
        [0x9000, 9, 0, 0],
      ],
      {
        nodes: '3@0,2 2@1,1 1@2,0 5@3,2 4@4,1 6@6,0 7@7,1 9@9,1 8@10,0',
        edges: '2↙3 1↙2 1↘4 4↙5 6↙4 6↘7 8↙9 8↘7',
      }
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });
});

describe('drawForest orders trees by the lowest address they took', () => {
  it('not by the root’s address: the tree whose child is at 0x1000 comes before the root at 0x2000', () => {
    const check = drawn(
      '1 at 0x5000 left → 2 at 0x1000; 3 at 0x2000 right → 4 at 0x3000',
      'the tree of 1 holds 0x1000, the lowest address, so it comes first, though its root is at 0x5000',
      [
        [0x5000, 1, 0x1000, 0],
        [0x1000, 2, 0, 0],
        [0x2000, 3, 0, 0x3000],
        [0x3000, 4, 0, 0],
      ],
      { nodes: '2@0,1 1@1,0 3@3,0 4@4,1', edges: '1↙2 3↘4' }
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });

  it('a node another tree took doesn’t count for the tree that links to it', () => {
    const check = drawn(
      '1 at 0x3000 left → 2, right → 4; 2 at 0x1000 left → 3 at 0x8000; 4 at 0x7000 right → 5 at 0x9000; 6 at 0x4000 left → 7 at 0x5000, right → 2; 8 at 0x2000 right → 9 at 0x6000',
      '1 reaches 5 nodes and takes 2; 6 reaches 4 and takes 6 and 7; 8 takes 8 and 9. The tree of 1 holds 0x1000, the tree of 8 holds 0x2000, the tree of 6 only 0x4000, as 2 isn’t its own',
      [
        [0x3000, 1, 0x1000, 0x7000],
        [0x1000, 2, 0x8000, 0],
        [0x8000, 3, 0, 0],
        [0x7000, 4, 0, 0x9000],
        [0x9000, 5, 0, 0],
        [0x4000, 6, 0x5000, 0x1000],
        [0x5000, 7, 0, 0],
        [0x2000, 8, 0, 0x6000],
        [0x6000, 9, 0, 0],
      ],
      {
        nodes: '3@0,2 2@1,1 1@2,0 4@3,1 5@4,2 8@6,0 9@7,1 7@9,1 6@10,0',
        edges: '2↙3 1↙2 1↘4 4↘5 8↘9 6↙7 6↘2',
      }
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });
});

describe('drawForest roots a cycle at its lowest address', () => {
  it('not at a tail below the cycle with a lower address', () => {
    const check = drawn(
      '1 at 0x2000 left → 2 at 0x3000; 2 left → 3 at 0x1000, right → 1',
      'the cycle 1 ⇄ 2 has nothing leading into it, so its root is 1, its lowest address; 3, at a lower address, is below the cycle, not in it',
      [
        [0x2000, 1, 0x3000, 0],
        [0x3000, 2, 0x1000, 0x2000],
        [0x1000, 3, 0, 0],
      ],
      { nodes: '3@0,2 2@1,1 1@2,0', edges: '2↙3 2↘1 1↙2' }
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });

  it('a cycle that something outside leads into has no root of its own', () => {
    const check = drawn(
      '9 at 0x5000 right → 2 at 0x3000; 1 at 0x2000 left → 2; 2 right → 1',
      '9 leads into the cycle 1 ⇄ 2, so 9 is the only root, and 2 is under 9 where 9’s link meets the cycle, with 1 under 2, though 1 is the cycle’s lowest address',
      [
        [0x5000, 9, 0, 0x3000],
        [0x2000, 1, 0x3000, 0],
        [0x3000, 2, 0, 0x2000],
      ],
      { nodes: '9@0,0 2@1,1 1@2,2', edges: '9↘2 2↘1 1↙2' }
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });

  it('two cycles that share a tail: each is rooted at its lowest address, and the lower root takes the tail', () => {
    const check = drawn(
      '1 at 0x4000 left → 2 at 0x6000; 2 left → 5, right → 1; 3 at 0x3000 right → 4 at 0x5000; 4 left → 3, right → 5; 5 at 0x1000',
      'the cycles 1 ⇄ 2 and 3 ⇄ 4 are rooted at 1 and 3, and each reaches 3 nodes, so 3, at the lower address, takes 5. The tree of 3 holds 0x1000, so it comes first',
      [
        [0x4000, 1, 0x6000, 0],
        [0x6000, 2, 0x1000, 0x4000],
        [0x3000, 3, 0, 0x5000],
        [0x5000, 4, 0x3000, 0x1000],
        [0x1000, 5, 0, 0],
      ],
      { nodes: '3@0,0 4@1,1 5@2,2 2@4,1 1@5,0', edges: '3↘4 4↙3 4↘5 2↙5 2↘1 1↙2' }
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });
});

describe('drawForest has a cycle’s root compete with other roots by what it reaches', () => {
  it('a cycle that reaches more than an ordinary root takes the tail they share', () => {
    const check = drawn(
      '1 at 0x5000 left → 2 at 0x6000; 2 left → 3 at 0x7000, right → 1; 4 at 0x1000 right → 3',
      'the cycle 1 ⇄ 2, rooted at 1, reaches 3 nodes and the root 4 reaches 2, so the cycle takes 3, though 4 has the lowest address, and 4 is a single node after the tree',
      [
        [0x5000, 1, 0x6000, 0],
        [0x6000, 2, 0x7000, 0x5000],
        [0x7000, 3, 0, 0],
        [0x1000, 4, 0, 0x7000],
      ],
      { nodes: '3@0,2 2@1,1 1@2,0 4@4,0', edges: '2↙3 2↘1 1↙2 4↘3' }
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });

  it('an ordinary root that reaches more than a cycle takes the tail they share', () => {
    const check = drawn(
      '1 at 0x1000 left → 2 at 0x2000; 2 left → 3 at 0x9000, right → 1; 4 at 0x5000 left → 5 at 0x6000, right → 3; 5 left → 6 at 0x7000',
      'the root 4 reaches 4 nodes and the cycle 1 ⇄ 2, rooted at 1, reaches 3, so 4 takes 3, though the cycle has the lowest address. The cycle’s tree holds 0x1000, so it comes first',
      [
        [0x1000, 1, 0x2000, 0],
        [0x2000, 2, 0x9000, 0x1000],
        [0x9000, 3, 0, 0],
        [0x5000, 4, 0x6000, 0x9000],
        [0x6000, 5, 0x7000, 0],
        [0x7000, 6, 0, 0],
      ],
      { nodes: '2@0,1 1@1,0 6@3,2 5@4,1 4@5,0 3@6,1', edges: '2↙3 2↘1 1↙2 5↙6 4↙5 4↘3' }
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });
});
