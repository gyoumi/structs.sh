import { describe, expect, it } from 'vitest';
import { drawLists } from './drawLists';
import {
  describeMade,
  type MadeNode,
  madeState,
  NODE_ANNOTATION,
  showNodes,
} from './__tests__/listsTestKit';

// Which of two equally long chains into one node goes first
// (docs/structs-compiler.md, section 17, "When chains are as long as each
// other, they stay where they are"): the one that was on that node's row in
// `previous`, the drawing of the step before (any node of the chain at the y
// the shared node had there); the one further left there if both were; then
// the rest in the order they were down the page, by the node pointing at the
// shared one; and if neither chain was drawn, or there's no `previous`, the
// one with the lowest address anywhere in it. A longer chain still goes first. Made by hand, so each case has exactly
// the addresses and the step before it needs; `previous` is drawLists' own
// drawing of the state before. Labels are values; x = 100 + 102 × column.

/** A node valued `value` at `at`, its next at `next` (0x0 for NULL). */
const n = (value: number, at: string, next = '0x0'): MadeNode => ({ at, value, next });

/** The drawing of `now`, from the drawing of `before`, or with no previous when `before` is null. */
const drawFrom = (before: MadeNode[] | null, now: MadeNode[]) => {
  const previous = before && drawLists(madeState(before), NODE_ANNOTATION);
  return {
    previous: showNodes(previous ?? undefined),
    nodes: showNodes(drawLists(madeState(now), NODE_ANNOTATION, previous ?? undefined)),
    where: `step before [${before ? describeMade(before) : 'none'}], this step [${describeMade(now)}]`,
  };
};

describe('two chains of one into 5, at a row of their own', () => {
  // 1@0x10 and 2@0x30 both point at 5@0x40; 1 has the lower address.
  const now = [n(1, '0x10', '0x40'), n(2, '0x30', '0x40'), n(5, '0x40')];

  it('the one on 5’s row at the step before goes first, though the other has the lower address', () => {
    const { previous, nodes, where } = drawFrom(
      [n(1, '0x10'), n(2, '0x30', '0x40'), n(5, '0x40')],
      now
    );
    expect(
      previous,
      `${where}: the step before is two lists, 1 alone (the lowest address) and then 2 -> 5, 182 below`
    ).toBe('1@100,25 2@100,207 5@202,207');
    expect(
      nodes,
      `${where}: 2 was on 5's row (y = 207) and 1 wasn't, so 2 -> 5 stays straight and 1 goes in a row below, though 1 has the lower address`
    ).toBe('2@100,25 5@202,25 1@100,170');
  });

  it('with no previous, the one with the lowest address goes first', () => {
    const { nodes, where } = drawFrom(null, now);
    expect(nodes, `${where}, drawn with no previous: 1 has the lower address`).toBe(
      '1@100,25 5@202,25 2@100,170'
    );
  });

  it('with neither on 5’s row, the one drawn at the step before goes first, though the other has the lower address', () => {
    const { previous, nodes, where } = drawFrom(
      [n(2, '0x30'), n(7, '0x50', '0x40'), n(5, '0x40')],
      [...now, n(7, '0x50')]
    );
    expect(previous, `${where}: the step before is 2 alone, then 7 -> 5`).toBe(
      '2@100,25 7@100,207 5@202,207'
    );
    expect(
      nodes,
      `${where}: 5 was on y = 207, where neither 1 nor 2 was; 2 was drawn (at y = 25) and 1 wasn't, so 2 goes first though 1 has the lower address; 7, now alone, is the next list`
    ).toBe('2@100,25 5@202,25 1@100,170 7@100,352');
  });

  it('with neither on 5’s row because 5 is new, the one drawn at the step before goes first', () => {
    const { previous, nodes, where } = drawFrom([n(2, '0x30')], now);
    expect(previous, `${where}: the step before is 2 alone, on the first row`).toBe('2@100,25');
    expect(
      nodes,
      `${where}: 5 wasn't drawn at the step before, so neither chain was on its row; 2 was drawn and 1 wasn't, so 2 goes first though 1 has the lower address`
    ).toBe('2@100,25 5@202,25 1@100,170');
  });

  it('with both drawn but neither on 5’s row, the one higher up the page goes first', () => {
    // 2 alone, then 1 is made: a new list goes last, so 1 is drawn below 2.
    const first = drawLists(madeState([n(2, '0x30')]), NODE_ANNOTATION);
    const second = drawLists(madeState([n(1, '0x10'), n(2, '0x30')]), NODE_ANNOTATION, first);
    const nodes = showNodes(drawLists(madeState(now), NODE_ANNOTATION, second));
    const where = `steps [${describeMade([n(2, '0x30')])}], then [${describeMade([n(1, '0x10'), n(2, '0x30')])}], then [${describeMade(now)}]`;
    expect(
      showNodes(second),
      `${where}: at the second step 1 is a new list, so it goes below 2 though its address is lower`
    ).toBe('2@100,25 1@100,207');
    expect(
      nodes,
      `${where}: 5 is new, so neither chain was on its row; both were drawn, 2 higher up than 1, so 2 -> 5 is straight and 1 goes below`
    ).toBe('2@100,25 5@202,25 1@100,170');
  });
});

describe('two chains of three into 9, with no previous', () => {
  it('the one with the lowest address anywhere in it goes first, not just at its start or end', () => {
    const { nodes, where } = drawFrom(null, [
      n(1, '0x90', '0x10'),
      n(2, '0x10', '0x80'),
      n(3, '0x80', '0xa0'),
      n(4, '0x30', '0x40'),
      n(5, '0x40', '0x50'),
      n(6, '0x50', '0xa0'),
      n(9, '0xa0'),
    ]);
    expect(
      nodes,
      `${where}, drawn with no previous: 1 -> 2 -> 3 has the lowest address of all, 2@0x10, in its middle, so it goes first, though 4 -> 5 -> 6 starts and ends lower`
    ).toBe('1@100,25 2@202,25 3@304,25 9@406,25 4@100,170 5@202,170 6@304,170');
  });
});

describe('two chains both on the row at the step before', () => {
  // 2@0x30 -> 3@0x10 -> 5@0x40, then 2's next moves to 5: 2 and 3 both point at 5.
  it('the one further left goes first, though the other has the lower address', () => {
    const { previous, nodes, where } = drawFrom(
      [n(2, '0x30', '0x10'), n(3, '0x10', '0x40'), n(5, '0x40')],
      [n(2, '0x30', '0x40'), n(3, '0x10', '0x40'), n(5, '0x40')]
    );
    expect(previous, `${where}: the step before is the row 2 -> 3 -> 5`).toBe(
      '2@100,25 3@202,25 5@304,25'
    );
    expect(
      nodes,
      `${where}: 2 (x = 100) and 3 (x = 202) were both on 5's row; 2 was further left, so 2 -> 5 is straight and 3 goes below, though 3 has the lower address`
    ).toBe('2@100,25 5@202,25 3@100,170');
  });
});

describe('a longer chain', () => {
  it('goes first, ahead of a chain that was on the row', () => {
    const { previous, nodes, where } = drawFrom(
      [n(7, '0x10', '0x40'), n(5, '0x40'), n(8, '0x50'), n(9, '0x60')],
      [n(7, '0x10', '0x40'), n(5, '0x40'), n(8, '0x50', '0x60'), n(9, '0x60', '0x40')]
    );
    expect(previous, `${where}: the step before is 7 -> 5, then 8 and 9 alone`).toBe(
      '7@100,25 5@202,25 8@100,207 9@100,389'
    );
    expect(
      nodes,
      `${where}: 8 -> 9 is two long and 7 one, so 8 -> 9 -> 5 is straight though 7 was on 5's row; ties only settle chains as long as each other`
    ).toBe('8@100,25 9@202,25 5@304,25 7@202,170');
  });
});

describe('a tie on a row that joins', () => {
  // 1 -> 2 -> 3 -> 4 -> 5 at 0x100 up; 7 -> 6 into 4 on a row below. Then 8,
  // with the lowest address, joins 6 too: 7 and 8 are chains of one into 6.
  const straight = [
    n(1, '0x100', '0x110'),
    n(2, '0x110', '0x120'),
    n(3, '0x120', '0x130'),
    n(4, '0x130', '0x140'),
    n(5, '0x140'),
    n(6, '0x20', '0x130'),
    n(7, '0x30', '0x20'),
  ];
  const top = '1@100,25 2@202,25 3@304,25 4@406,25 5@508,25';

  it('follows the same rule: the one on 6’s row at the step before goes first', () => {
    const { previous, nodes, where } = drawFrom(
      [...straight, n(8, '0x10')],
      [...straight, n(8, '0x10', '0x20')]
    );
    expect(
      previous,
      `${where}: the step before has 7 -> 6 in a row 145 below, ending one column left of 4; 8 is alone, the top list as it has the lowest address`
    ).toBe(`8@100,25 1@100,207 2@202,207 3@304,207 4@406,207 5@508,207 7@202,352 6@304,352`);
    expect(
      nodes,
      `${where}: 7 was on 6's row and 8 wasn't, so 7 -> 6 stays on the row that joins 4, and 8 goes in a row below it, one column left of 6`
    ).toBe(`${top} 7@202,170 6@304,170 8@202,315`);
  });

  it('with no previous, the lowest address goes first there too', () => {
    const { nodes, where } = drawFrom(null, [...straight, n(8, '0x10', '0x20')]);
    expect(nodes, `${where}, drawn with no previous: 8 has the lower address`).toBe(
      `${top} 8@202,170 6@304,170 7@202,315`
    );
  });
});
