// drawingPrograms.ts: the drawing expected at a line, for a generated program
// (from its heap) and for four unedited known programs (bst.c as Binary Tree
// Node, delete.c / append.c / loop_prepend.c as Linked List Node).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { kitTrees } from './drawingLayoutKit.mjs';
import { around, expectCall, isKnown, kitHeap, load, readProgram, runProgram, show } from './drawingTestKit.mjs';

const { DRAWING_FILE, KNOWN_PROGRAMS, treesAt } = await load('./drawingPrograms.ts');
const { drawingSource } = await load('./drawingProgram.ts');
const { expectedBinaryGraph } = await load('./drawingGraph.ts');

const sourceOf = (name) => readFileSync(new URL(`../../e2e/programs/${name}`, import.meta.url), 'utf8');
const listConfig = (next) => ({ role: 'linkedList', next });
const treeConfig = (left = 'left', right = 'right') => ({ role: 'binaryTree', left, right });
const listExpected = (trees) => (trees.length === 0 ? { mode: 'empty' } : { mode: 'list', trees });

const expectAt = (name, text, line, config, expected, why) =>
  expectCall('treesAt', treesAt, [name, text, line, config], expected, `${why}:\n${around(text, Number.isInteger(line) ? line : 1)}\n`);

describe('DRAWING_FILE and KNOWN_PROGRAMS', () => {
  it('names drawing.c and the four known programs', () => {
    assert.equal(DRAWING_FILE, 'drawing.c');
    assert.deepEqual([...KNOWN_PROGRAMS].sort(), ['append.c', 'bst.c', 'delete.c', 'loop_prepend.c']);
  });
});

describe('treesAt: known programs', () => {
  it('bst.c as Binary Tree Node (left, right)', () => {
    const text = sourceOf('bst.c');
    const cfg = treeConfig('left', 'right');
    expectAt('bst.c', text, 26, cfg, { mode: 'empty' }, 'before tree = NULL');
    expectAt('bst.c', text, 28, cfg, { mode: 'tree', graph: { nodes: [{ text: '5', names: ['tree'] }], edges: [] } }, 'after inserting 5');
    expectAt('bst.c', text, 29, cfg, {
      mode: 'tree',
      graph: { nodes: [{ text: '5', names: ['tree'] }, { text: '3', names: [] }], edges: [{ from: 0, to: 1, side: 'left' }] },
    }, 'after inserting 3');
    expectAt('bst.c', text, 30, cfg, {
      mode: 'tree',
      graph: {
        nodes: [{ text: '5', names: ['tree'] }, { text: '3', names: [] }, { text: '8', names: [] }],
        edges: [{ from: 0, to: 1, side: 'left' }, { from: 0, to: 2, side: 'right' }],
      },
    }, 'after inserting 8');
    expectAt('bst.c', text, 30, listConfig('left'), null, 'bst.c table is for default Binary Tree Node');
    expectAt('bst.c', text, 30, treeConfig('right', 'left'), null, 'swapped fields are outside table');
  });

  it('delete.c, append.c, loop_prepend.c as Linked List Node', () => {
    const tables = [
      ['delete.c', {
        33: [], 34: [], 35: ['3<-list'], 36: ['3(2<-list)'], 37: ['3(2(1<-list))'],
        38: ['1(2(3<-list))'], 39: ['1(2<-list)'], 40: ['1(2<-list)'],
      }],
      ['append.c', { 28: [], 29: [], 30: ['1<-list'], 31: ['2(1<-list)'], 32: ['3(2(1<-list))'] }],
      ['loop_prepend.c', { 16: [], 18: ['1(2(3<-list))'], 19: ['1(2(3<-list))', '8(9<-other)'], 20: ['1(2(3<-list))', '8(9<-other)'] }],
    ];
    for (const [name, table] of tables) {
      const text = sourceOf(name);
      for (const [line, trees] of Object.entries(table)) {
        expectAt(name, text, Number(line), listConfig('next'), listExpected(trees), `${name} line ${line}`);
      }
    }
    expectAt('append.c', sourceOf('append.c'), 31, null, null, 'no config');
    expectAt('append.c', sourceOf('append.c').replace('append(list, 2)', 'append(list, 7)'), 31, listConfig('next'), null, 'edited program');
  });
});

describe('treesAt: generated programs', () => {
  it('seeds 0 to 59: list mode and binary tree mode match kit', () => {
    for (let seed = 0; seed < 60; seed += 1) {
      const text = drawingSource(seed);
      const read = readProgram(text);
      const { states } = runProgram(read.statements, read.fields);
      [...read.statements.map((s) => s.line), read.returnLine].forEach((line, k) => {
        const heap = kitHeap(states[k]);
        const known = isKnown(states[k]);
        if (seed % 2 === 0) {
          const want = known ? listExpected(kitTrees(heap, 'next')) : null;
          expectAt(DRAWING_FILE, text, line, listConfig('next'), want, `seed ${seed} line ${line}`);
        } else {
          const want = known ? (heap.nodes.length === 0 ? { mode: 'empty' } : { mode: 'tree', graph: expectedBinaryGraph(heap, 'left', 'right') }) : null;
          expectAt(DRAWING_FILE, text, line, treeConfig('left', 'right'), want, `seed ${seed} line ${line} binary tree`);
        }
        expectAt(DRAWING_FILE, text, line, null, null, `seed ${seed} null config`);
      });
    }
  });
});
