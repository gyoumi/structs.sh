// drawingGraph.ts: checks the new SVG.js debugger drawing (`#debugger-lists-canvas`
// and `#debugger-trees-canvas`), unset `??` values, NODE_GAP 204, cubic Bezier
// list arrows (straight, joining from below, circular back), list pointer markers,
// and binary tree edges & pointer names.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  backListArrow, dn, emptyDrawnGraph, heapOf, hn, joiningListArrow, kitTrees,
  layOut, listMarkerAt, listNamesAt, NODE_GAP, straightListArrow, treeLineBetween,
} from './drawingLayoutKit.mjs';
import { around, deepFreeze, expectCall, expectProblem, kitHeap, load, readProgram, runProgram, show } from './drawingTestKit.mjs';

const { cutValues, drawnAreaOf, expectedBinaryGraph, expectedTrees, overlaps, readTrees, treesDifference } = await load('./drawingGraph.ts');
const { drawingSource } = await load('./drawingProgram.ts');

const next = (to) => ({ next: to });
const lr = (left, right) => ({ left, right });

/** 1 -> 30 <- 2, 30 -> ?? (unset), and 7 alone; a on 1, b on 30, c and d on 7. */
const SHARED_HEAP = deepFreeze(heapOf(
  [hn(1, 1, next(3)), hn(2, 2, next(3)), hn(3, 30, next(4)), hn(4, null, next(null)), hn(5, 7, next(null))],
  [['a', 1], ['b', 3], ['c', 5], ['d', 5]],
));
const SHARED_TREES = ['7<-c,d', '??(30<-b(1<-a 2))'];
const SHARED = deepFreeze(layOut(SHARED_HEAP, 'next').graph);

const changed = (change, base = SHARED) => {
  const graph = structuredClone(base);
  change(graph);
  return graph;
};

const settledList = (graph, listTrees, why) =>
  expectCall('readTrees', readTrees, [graph], { status: 'settled', listTrees, treeGraph: { nodes: [], edges: [] } }, why);

function unsettled(graph, why) {
  const frozen = deepFreeze(graph);
  const result = readTrees(frozen);
  assert.ok(result?.status === 'unsettled' && typeof result.why === 'string' && result.why.length > 0,
    `readTrees(${show(frozen)}) should be unsettled because ${why}; got ${show(result)}`);
  return result;
}

describe('expectedTrees (list mode)', () => {
  const expected = (heap, field, trees, why) => expectCall('expectedTrees', expectedTrees, [heap, field], trees, why);
  it('formats chains, shared tails, circles, and unset ?? values', () => {
    const chain = heapOf([hn(1, 1, next(2)), hn(2, 2, next(3)), hn(3, 3, next(null))], [['list', 1], ['last', 3]]);
    expected(chain, 'next', ['3<-last(2(1<-list))'], '1 -> 2 -> 3 with list on 1 and last on 3');
    expected(SHARED_HEAP, 'next', SHARED_TREES, 'unset malloc value is ??; 7 has c and d');
    expected(heapOf([hn(1, 0, next(null))], [['p', 1]]), 'next', ['0<-p'], 'calloc or assigned 0 is 0');
    expected(heapOf([hn(1, 3, next(2)), hn(2, 1, next(3)), hn(3, 2, next(1))], [['list', 1]]), 'next', ['[1 2 3<-list]'], 'circular list');
    expected(heapOf([hn(1, 7, next(1))], [['a', 1]]), 'next', ['[7<-a]'], 'self loop');
    expected(heapOf([]), 'next', [], 'empty heap');
  });
});

describe('readTrees: settled list drawings', () => {
  it('reads straight, joining-from-below, and circular-back SVG.js list layouts', () => {
    settledList(SHARED, SHARED_TREES, 'SHARED with joining arrow from below');
    settledList(emptyDrawnGraph(), [], 'empty drawing');
    const loop = heapOf([hn(1, 1, next(2)), hn(2, 2, next(3)), hn(3, 3, next(1)), hn(4, 4, next(2))], [['a', 1]]);
    settledList(layOut(loop, 'next').graph, ['[1<-a 2(4) 3]'], 'circular list with joining branch');
    settledList(layOut(heapOf([hn(1, 7, next(1))]), 'next').graph, ['[7]'], 'self loop');
  });
});

describe('readTrees: unsettled list drawings', () => {
  it('rejects faded shapes and non-finite coordinates', () => {
    unsettled(changed((g) => { g.faded.push('list node 7'); }), 'faded node');
    unsettled(changed((g) => { g.list.nodes[0].x = Number.NaN; }), 'NaN x');
    unsettled(changed((g) => { g.list.arrows[0].curve[1].y = Infinity; }), 'Infinity curve control');
  });
  it('rejects missing arrowhead, wrong gap, or broken arrow endpoints', () => {
    unsettled(changed((g) => { g.list.arrows[0].arrowhead = false; }), 'arrow without arrowhead');
    unsettled(changed((g) => { g.list.arrows[0].x1 += 6; g.list.arrows[0].curve[0].x += 6; }), 'arrow start 6px off');
    unsettled(changed((g) => { g.list.arrows[0].x2 -= 6; g.list.arrows[0].curve[3].x -= 6; }), 'arrow end 6px off');
    const badGap = emptyDrawnGraph();
    badGap.list.nodes.push(dn('1', 200, 50), dn('2', 200 + NODE_GAP + 8, 50));
    badGap.list.arrows.push(straightListArrow(badGap.list.nodes[0], badGap.list.nodes[1]));
    unsettled(badGap, 'nodes 212 apart instead of 204');
  });
  it('rejects back arrows that do not close a circle or lack an arc above the row', () => {
    const flatBack = emptyDrawnGraph();
    flatBack.list.nodes.push(dn('1', 200, 50), dn('2', 404, 50));
    const back = backListArrow(flatBack.list.nodes[1], flatBack.list.nodes[0]);
    back.curve[1].y = 40;
    back.curve[2].y = 40;
    flatBack.list.arrows.push(straightListArrow(flatBack.list.nodes[0], flatBack.list.nodes[1]), back);
    unsettled(flatBack, 'back arrow does not arc above row');

    const noCircle = emptyDrawnGraph();
    noCircle.list.nodes.push(dn('1', 200, 50), dn('2', 404, 50));
    noCircle.list.arrows.push(backListArrow(noCircle.list.nodes[1], noCircle.list.nodes[0]));
    unsettled(noCircle, 'back arrow closes no circle');
  });
  it('rejects missing pointer markers, stray markers, and orphan names', () => {
    unsettled(changed((g) => { g.list.markers.pop(); }), 'named node without pointer marker');
    unsettled(changed((g) => { g.list.markers.push(listMarkerAt(g.list.nodes[1])); }), 'marker under unnamed node');
    unsettled(changed((g) => { g.list.names.push({ name: 'ghost', x: 999, y: 999, width: 80 }); }), 'name at no node');
  });
  it('rejects joining arrow from below with wrong endpoint or wild control points', () => {
    const badJoin = emptyDrawnGraph();
    const top = dn('10', 404, 50);
    const low = dn('5', 200, 330);
    badJoin.list.nodes.push(top, low);
    const arrow = joiningListArrow(low, top);
    arrow.y2 = top.y - 40;
    arrow.curve[3].y = top.y - 40;
    badJoin.list.arrows.push(arrow);
    unsettled(badJoin, 'joining arrow arrives above target instead of lower-left arc');

    const wildJoin = emptyDrawnGraph();
    wildJoin.list.nodes.push(top, low);
    const bent = joiningListArrow(low, top);
    bent.curve[1].y = -500;
    wildJoin.list.arrows.push(bent);
    unsettled(wildJoin, 'joining arrow control point flies outside drawing');

    const steepJoin = emptyDrawnGraph();
    steepJoin.list.nodes.push(dn('10', 404, 50), dn('5', 200, 340));
    steepJoin.list.arrows.push({
      x1: 252, y1: 340, x2: 400, y2: 117, arrowhead: true,
      curve: [{ x: 252, y: 340 }, { x: 342, y: 340 }, { x: 314, y: 1557.5 }, { x: 400, y: 117 }],
    });
    unsettled(steepJoin, 'joining arrow near vertical exceeds 65-degree spread and swings below both nodes');

    const wildStraight = changed((g) => { g.list.arrows[0].curve[1].y = -500; });
    unsettled(wildStraight, 'straight arrow control point flies outside drawing');
  });
});

describe('readTrees & treesDifference: binary tree mode', () => {
  const bstGraph = () => {
    const n5 = dn('5', 300, 100);
    const n3 = dn('3', 200, 260);
    const n8 = dn('8', 400, 260);
    return {
      list: { nodes: [], arrows: [], markers: [], names: [] },
      tree: {
        nodes: [n5, n3, n8],
        lines: [treeLineBetween(n5, n3), treeLineBetween(n5, n8)],
        names: [{ name: 'tree', x: 300, y: 32, width: 60 }],
      },
      faded: [],
    };
  };
  const bstHeap = heapOf([hn(1, 5, lr(2, 3)), hn(2, 3, lr(null, null)), hn(3, 8, lr(null, null))], [['tree', 1]]);

  it('matches BST drawn in #debugger-trees-canvas and catches left/right swap, same-column, or inverted child', () => {
    const expected = { mode: 'tree', graph: expectedBinaryGraph(bstHeap, 'left', 'right') };
    expectCall('treesDifference', treesDifference, [expected, bstGraph()], null, '5 -> (left 3, right 8) with tree on 5');
    const swapped = { mode: 'tree', graph: expectedBinaryGraph(bstHeap, 'right', 'left') };
    expectProblem('treesDifference', treesDifference, [swapped, bstGraph()], ['expected tree'], 'swapped left and right fails side check');

    const sameCol = bstGraph();
    sameCol.tree.names = [];
    sameCol.tree.nodes[1] = dn('3', 300, 260);
    sameCol.tree.lines[0] = treeLineBetween(sameCol.tree.nodes[0], sameCol.tree.nodes[1]);
    const unnamedHeap = heapOf([hn(1, 5, lr(2, 3)), hn(2, 3, lr(null, null)), hn(3, 8, lr(null, null))]);
    const unnamedExpected = { mode: 'tree', graph: expectedBinaryGraph(unnamedHeap, 'left', 'right') };
    expectProblem('treesDifference', treesDifference, [unnamedExpected, sameCol], ['expected tree'], 'left child in same column as parent fails side check');

    const aboveParent = bstGraph();
    aboveParent.tree.names = [];
    aboveParent.tree.nodes[1] = dn('3', 200, 20);
    aboveParent.tree.lines[0] = treeLineBetween(aboveParent.tree.nodes[0], aboveParent.tree.nodes[1]);
    expectProblem('treesDifference', treesDifference, [unnamedExpected, aboveParent], ['expected tree'], 'left child drawn above parent fails side check');

    const cycleHeap = heapOf([hn(1, 5, lr(2, null)), hn(2, 3, lr(null, 1))], [['tree', 1]]);
    const n5 = dn('5', 300, 100);
    const n3 = dn('3', 200, 260);
    const cycleDrawn = {
      list: { nodes: [], arrows: [], markers: [], names: [] },
      tree: { nodes: [n5, n3], lines: [treeLineBetween(n5, n3), treeLineBetween(n3, n5)], names: [{ name: 'tree', x: 300, y: 32, width: 60 }] },
      faded: [],
    };
    expectCall('treesDifference', treesDifference, [{ mode: 'tree', graph: expectedBinaryGraph(cycleHeap, 'left', 'right') }, cycleDrawn], null, 'cycle back-edge going upward still passes');
  });

  it('ignores zero-length self-loop lines and catches missing arrowheads or orphan tree names', () => {
    const selfHeap = heapOf([hn(1, 7, lr(1, null))], [['p', 1]]);
    const g = emptyDrawnGraph();
    g.tree.nodes.push(dn('7', 200, 100));
    g.tree.lines.push({ x1: 200, y1: 100, x2: 200, y2: 100, arrowhead: true });
    g.tree.names.push({ name: 'p', x: 200, y: 32, width: 20 });
    expectCall('treesDifference', treesDifference, [{ mode: 'tree', graph: expectedBinaryGraph(selfHeap, 'left', 'right') }, g], null, 'zero-length self-loop line ignored');

    const noArrow = bstGraph();
    noArrow.tree.lines[0].arrowhead = false;
    unsettled(noArrow, 'tree edge without arrowhead');

    const badName = bstGraph();
    badName.tree.names.push({ name: 'stray', x: 900, y: 900, width: 60 });
    unsettled(badName, 'orphan tree name');
  });
});

describe('overlaps, cutValues, and drawnAreaOf', () => {
  it('detects overlapping nodes (< 100 apart) and wide labels (> 100) across both layers', () => {
    expectCall('overlaps', overlaps, [SHARED], [], 'SHARED nodes are well spaced');
    const close = changed((g) => { g.list.nodes.push(dn('9', g.list.nodes[0].x + 30, g.list.nodes[0].y + 40)); });
    assert.equal(overlaps(close).length, 1, 'nodes 50 apart should be reported');
    expectCall('cutValues', cutValues, [SHARED], [], 'short values fit inside 100');
    const wide = changed((g) => { g.list.nodes[0].textWidth = 105; });
    expectCall('cutValues', cutValues, [wide], ['1'], 'textWidth 105 exceeds 100');
    const area = drawnAreaOf(SHARED);
    assert.equal(area.nodes.length, SHARED.list.nodes.length);
    assert.equal(area.curves.length, SHARED.list.arrows.length);
    assert.equal(area.names.length, SHARED.list.names.length);
  });
});

describe('generated programs: seeds 0 to 79', () => {
  it('every list layout reads back settled and matches expectedTrees without overlaps', () => {
    for (let seed = 0; seed < 80; seed += 1) {
      const text = drawingSource(seed);
      const read = readProgram(text);
      const { states } = runProgram(read.statements, read.fields);
      states.forEach((world, k) => {
        const line = k < read.statements.length ? read.statements[k].line : read.returnLine;
        const heap = deepFreeze(kitHeap(world));
        for (const field of read.fields) {
          const where = `drawingSource(${seed}) line ${line} along ${field}\n${around(text, line)}\n`;
          const trees = kitTrees(heap, field);
          const graph = layOut(heap, field).graph;
          expectCall('expectedTrees', expectedTrees, [heap, field], trees, where);
          settledList(graph, trees, where);
          expectCall('overlaps', overlaps, [graph], [], where);
        }
      });
    }
  });
});
