// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { describeListOp, type ListOp } from '@/Services/compiler/__tests__/listStepsTestKit';
import { COMPARISON_TIMEOUT, freshStages } from '@/test/bstStepParity';
import { compareListOperations } from '@/test/listPageParity';
import { randomListSequences } from '@/test/listStepRuns';
import { stubSvgLayout } from '@/test/svgLayout';

// The linked list page on linked_list.c (step 5d in docs/structs-compiler.md)
// against the hand-written list it replaced, over several operations in a
// row on one list, in both themes, random runs of operations, and a long
// list. Each operation's C runs on the list as drawn, so an operation that
// follows another has to start from where that one left the list. Needs the
// instrumenter built first: `pnpm run instrumenter`.

stubSvgLayout({ groups: true });
vi.setConfig({ testTimeout: COMPARISON_TIMEOUT });
beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  freshStages();
});
afterEach(() => setCanvasTheme());

const op = (command: string, ...args: number[]): ListOp => ({ command, args });

const SEQUENCES: { name: string; data: number[]; ops: ListOp[] }[] = [
  {
    name: 'every operation in turn',
    data: [10, 20, 30],
    ops: [
      op('prepend', 5),
      op('append', 40),
      op('insert', 25, 3),
      op('search', 25),
      op('delete', 2),
      op('search', 99),
      op('append', 50),
    ],
  },
  {
    name: 'emptied, then built again from empty with every way of adding',
    data: [10, 20],
    ops: [
      op('delete', 1),
      op('delete', 0),
      op('search', 10),
      op('append', 7),
      op('delete', 0),
      op('prepend', 7),
      op('delete', 0),
      op('insert', 7, 0),
      op('insert', 7, 1),
    ],
  },
  {
    name: 'repeated values, 0 and 99, at both ends and in the middle',
    data: [0, 99, 0],
    ops: [
      op('prepend', 99),
      op('append', 0),
      op('search', 0),
      op('search', 99),
      op('insert', 0, 2),
      op('delete', 5),
      op('delete', 0),
      op('search', 7),
    ],
  },
  {
    name: 'a node deleted from the middle, then one inserted where it was, then searched for',
    data: [10, 20, 30, 40],
    ops: [op('delete', 2), op('insert', 30, 2), op('search', 30), op('delete', 3)],
  },
  {
    name: 'deletes out of range in between, which play nothing',
    data: [1, 2],
    ops: [op('delete', 2), op('append', 3), op('delete', 5), op('delete', -1), op('delete', 2)],
  },
];

describe('GraphicalLinkedList on linked_list.c, several operations on one list', () => {
  it.each(SEQUENCES)('$name', ({ name, data, ops }) => {
    const { visibleAtRest, expectedAtRest } = compareListOperations(name, data, ops);
    expect(
      visibleAtRest,
      `${name}: ${ops.map(describeListOp).join(', ')} on [${data}]: things the page shows at rest before and after each operation, or the comparison saw nothing`
    ).toEqual(expectedAtRest);
  });

  it.each(SEQUENCES)('$name, in the dark theme', ({ name, data, ops }) => {
    setCanvasTheme(canvasThemes.dark);
    freshStages();
    const { visibleAtRest, expectedAtRest } = compareListOperations(
      `${name}, dark theme`,
      data,
      ops
    );
    expect(
      visibleAtRest,
      `${name}, dark theme: things the page shows at rest before and after each operation, or the comparison saw nothing`
    ).toEqual(expectedAtRest);
  });

  it.each(randomListSequences(20261228, 8, 6))(
    'seed $seed: 6 random operations',
    ({ seed, data, ops }) => {
      const { visibleAtRest, expectedAtRest } = compareListOperations(`seed ${seed}`, data, ops);
      expect(
        visibleAtRest,
        `seed ${seed}: ${ops.map(describeListOp).join(', ')} on [${data}]: things the page shows at rest before and after each operation, or the comparison saw nothing`
      ).toEqual(expectedAtRest);
    }
  );
});

describe('GraphicalLinkedList on linked_list.c, a list of 30 values', () => {
  it('appends, inserts, searches and deletes like the page', () => {
    const data = Array.from({ length: 30 }, (_, i) => (i * 7) % 20);
    const { list } = compareListOperations(
      '30 values',
      data,
      [op('append', 99), op('insert', 0, 15), op('search', 19), op('delete', 31), op('delete', 0)],
      100
    );
    expect(
      list.data,
      `[${data}], then append(99), insert(0, 15), search(19), delete(31), delete(0): GraphicalLinkedList.data`
    ).toEqual([...data.slice(1, 15), 0, ...data.slice(15)]);
  }, 300_000);
});
