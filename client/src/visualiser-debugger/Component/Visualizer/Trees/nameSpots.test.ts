import { describe, expect, it } from 'vitest';
import type { DrawnTrees } from './drawTrees';
import { nameSpots } from './nameSpots';

const node = (key: string, x: number, y: number) => ({ key, label: key, x, y });

/** 50 over 25 and 75, over the cousins 37 and 62, with `names` on the cousins. */
const cousins = (names: DrawnTrees['names']): DrawnTrees => ({
  nodes: [
    node('25', 100, 75),
    node('37', 164, 150),
    node('50', 228, 0),
    node('62', 292, 150),
    node('75', 356, 75),
  ],
  edges: [
    { from: '25', side: 'right', to: '37' },
    { from: '50', side: 'left', to: '25' },
    { from: '50', side: 'right', to: '75' },
    { from: '75', side: 'left', to: '62' },
  ],
  names,
});

const spotsWith = (widths: Record<string, number>, names: DrawnTrees['names']) =>
  Object.fromEntries(nameSpots(cousins(names), (name) => widths[name]));

describe('names of neighbouring nodes', () => {
  it('lifts the right one when they would overlap', () => {
    const spots = spotsWith({ currentNode: 100, inorderSuccessor: 140 }, [
      { key: '37', names: ['currentNode'] },
      { key: '62', names: ['inorderSuccessor'] },
    ]);
    expect(
      spots,
      'currentNode (100 wide) on 37 reaches x 146 to 246, inorderSuccessor (140 wide) on 62 reaches 170 to 310: ' +
        'the second goes one line up, from baseline 116 to 96'
    ).toEqual({ currentNode: { x: 196, y: 116 }, inorderSuccessor: { x: 240, y: 96 } });
  });

  it('lifts a whole stack above a whole stack', () => {
    const spots = spotsWith({ currentNode: 100, c: 10, inorderSuccessor: 140, s: 10 }, [
      { key: '37', names: ['c', 'currentNode'] },
      { key: '62', names: ['inorderSuccessor', 's'] },
    ]);
    expect(
      [spots.c.y, spots.currentNode.y, spots.inorderSuccessor.y, spots.s.y],
      'baselines of c over currentNode on 37, and inorderSuccessor over s on 62. s is narrow and c is ' +
        'narrow, so one line is enough for no two names to overlap'
    ).toEqual([96, 116, 76, 96]);
  });

  it('leaves names that fit beside each other alone', () => {
    const spots = spotsWith({ curr: 36, succ: 36 }, [
      { key: '37', names: ['curr'] },
      { key: '62', names: ['succ'] },
    ]);
    expect([spots.curr.y, spots.succ.y], 'curr on 37 and succ on 62, both 36 wide').toEqual([
      116, 116,
    ]);
  });
});
