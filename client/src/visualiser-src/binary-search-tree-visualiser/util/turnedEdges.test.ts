import { describe, expect, it } from 'vitest';
import type { DrawnEdge, DrawnNode, EdgeEnd } from '@/Services/compiler/treeSteps';
import { turnedEdges, turningStages } from './turnedEdges';

const node = (key: string, column: number, depth: number, value = Number(key) || 0): DrawnNode => ({
  key,
  value,
  column,
  depth,
  tone: 'plain',
});

const edge = (from: string, side: 'left' | 'right', end: EdgeEnd, lit = false): DrawnEdge => ({
  from,
  side,
  end,
  lit,
});

const to = (key: string): EdgeEnd => ({ at: 'node', key });

describe('turnedEdges', () => {
  it('returns empty when no node moved, even if an edge reversed direction', () => {
    const nodes = [node('10', 0, 0), node('20', 1, 1)];
    const before = { nodes, edges: [edge('10', 'right', to('20'))] };
    const after = { nodes, edges: [edge('20', 'left', to('10'))] };
    expect(
      turnedEdges(before, after),
      '10->20 reversed to 20->10 without any node changing column or depth: no turned edge'
    ).toEqual([]);
  });

  it('returns empty when nodes moved without any edge reversing direction', () => {
    const before = {
      nodes: [node('10', 0, 0), node('20', 1, 1)],
      edges: [edge('10', 'right', to('20'))],
    };
    const after = {
      nodes: [node('10', 1, 0), node('20', 2, 1)],
      edges: [edge('10', 'right', to('20'))],
    };
    expect(
      turnedEdges(before, after),
      'nodes shifted right while 10->20 kept its direction: no turned edge'
    ).toEqual([]);
  });

  it('detects a single turned edge on a left rotation', () => {
    const was = edge('10', 'right', to('20'), true);
    const now = edge('20', 'left', to('10'), false);
    const before = {
      nodes: [node('10', 0, 0), node('20', 1, 1), node('30', 2, 2)],
      edges: [was, edge('20', 'right', to('30'))],
    };
    const after = {
      nodes: [node('10', 0, 1), node('20', 1, 0), node('30', 2, 1)],
      edges: [now, edge('20', 'right', to('30'))],
    };
    expect(
      turnedEdges(before, after),
      'left rotation at 10 (10 right->20 becomes 20 left->10): single turned edge'
    ).toEqual([{ was, now }]);
  });

  it('detects a single turned edge on a right rotation', () => {
    const was = edge('30', 'left', to('20'), true);
    const now = edge('20', 'right', to('30'), false);
    const before = {
      nodes: [node('10', 0, 2), node('20', 1, 1), node('30', 2, 0)],
      edges: [was, edge('20', 'left', to('10'))],
    };
    const after = {
      nodes: [node('10', 0, 1), node('20', 1, 0), node('30', 2, 1)],
      edges: [edge('20', 'left', to('10')), now],
    };
    expect(
      turnedEdges(before, after),
      'right rotation at 30 (30 left->20 becomes 20 right->30): single turned edge'
    ).toEqual([{ was, now }]);
  });

  it('detects multiple turned edges in one step', () => {
    const wasFirst = edge('10', 'right', to('20'));
    const wasSecond = edge('40', 'left', to('30'));
    const nowFirst = edge('20', 'left', to('10'));
    const nowSecond = edge('30', 'right', to('40'));
    const before = {
      nodes: [node('10', 0, 0), node('20', 1, 1), node('30', 2, 1), node('40', 3, 0)],
      edges: [wasFirst, wasSecond],
    };
    const after = {
      nodes: [node('10', 0, 1), node('20', 1, 0), node('30', 2, 0), node('40', 3, 1)],
      edges: [nowFirst, nowSecond],
    };
    expect(
      turnedEdges(before, after),
      'two edges turning in one step (10<->20 and 40<->30): both detected in before.edges order'
    ).toEqual([
      { was: wasFirst, now: nowFirst },
      { was: wasSecond, now: nowSecond },
    ]);
  });

  it('ignores edges whose end is gap or missing', () => {
    const before = {
      nodes: [node('10', 0, 0), node('20', 1, 1)],
      edges: [
        edge('10', 'left', { at: 'missing' }),
        edge('10', 'right', { at: 'gap', column: 1, depth: 1 }),
      ],
    };
    const after = {
      nodes: [node('10', 0, 1), node('20', 1, 0)],
      edges: [edge('20', 'left', to('10'))],
    };
    expect(
      turnedEdges(before, after),
      'before has only gap and missing edge ends while nodes move: no turned edge'
    ).toEqual([]);
  });
});

describe('turningStages', () => {
  it('returns empty when no edge turned', () => {
    const drawing = {
      nodes: [node('10', 0, 0), node('20', 1, 1)],
      edges: [edge('10', 'right', to('20'))],
    };
    expect(
      turningStages(drawing, drawing, []),
      'empty turned list: no intermediate stages'
    ).toEqual([]);
  });

  it('updates the old parent link first and the new parent link second, keeping before.nodes and lit status', () => {
    const untouchedLeft = edge('20', 'left', to('10'), true);
    const oldParentLink = edge('20', 'right', to('40'), true);
    const newParentLink = edge('40', 'left', to('30'), false);
    const untouchedRight = edge('40', 'right', to('50'), false);
    const before = {
      nodes: [
        node('10', 0, 1),
        node('20', 1, 0),
        node('30', 2, 2),
        node('40', 3, 1),
        node('50', 4, 2),
      ],
      edges: [untouchedLeft, oldParentLink, newParentLink, untouchedRight],
    };
    const after = {
      nodes: [
        node('10', 0, 2),
        node('20', 1, 1),
        node('30', 2, 2),
        node('40', 3, 0),
        node('50', 4, 1),
      ],
      edges: [
        edge('20', 'left', to('10'), false),
        edge('20', 'right', to('30'), false),
        edge('40', 'left', to('20'), true),
        edge('40', 'right', to('50'), true),
      ],
    };
    const turned = turnedEdges(before, after);
    const stages = turningStages(before, after, turned);
    expect(stages.length, 'single turned edge with inner subtree: 2 turning stages').toBe(2);
    expect(
      stages[0],
      'stage 1: nodes fixed, 20 right moves to 30 keeping lit=true, others as before'
    ).toEqual({
      nodes: before.nodes,
      edges: [untouchedLeft, newParentLink, untouchedRight, edge('20', 'right', to('30'), true)],
    });
    expect(
      stages[1],
      'stage 2: nodes fixed, 40 left moves to 20 keeping lit=false from before.edges, untouched stay as before'
    ).toEqual({
      nodes: before.nodes,
      edges: [
        untouchedLeft,
        untouchedRight,
        edge('20', 'right', to('30'), true),
        edge('40', 'left', to('20'), false),
      ],
    });
  });

  it('drops a removed old-parent link in stage 1 and adds a new unlit link in stage 2', () => {
    const untouched = edge('20', 'left', to('10'), true);
    const before = {
      nodes: [node('10', 0, 2), node('20', 1, 1), node('30', 2, 0)],
      edges: [edge('30', 'left', to('20'), true), untouched],
    };
    const after = {
      nodes: [node('10', 0, 1), node('20', 1, 0), node('30', 2, 1)],
      edges: [edge('20', 'left', to('10'), false), edge('20', 'right', to('30'), true)],
    };
    const stages = turningStages(before, after, turnedEdges(before, after));
    expect(
      stages,
      'right rotation without inner subtree: hide 30 left first, then add unlit 20 right'
    ).toEqual([
      { nodes: before.nodes, edges: [untouched] },
      { nodes: before.nodes, edges: [untouched, edge('20', 'right', to('30'), false)] },
    ]);
  });

  it('emits two stages per turned edge when multiple edges turn', () => {
    const before = {
      nodes: [node('10', 0, 0), node('20', 1, 1), node('30', 2, 1), node('40', 3, 0)],
      edges: [edge('10', 'right', to('20')), edge('40', 'left', to('30'))],
    };
    const after = {
      nodes: [node('10', 0, 1), node('20', 1, 0), node('30', 2, 0), node('40', 3, 1)],
      edges: [edge('20', 'left', to('10')), edge('30', 'right', to('40'))],
    };
    const stages = turningStages(before, after, turnedEdges(before, after));
    expect(
      stages.map(({ nodes, edges }) => ({ sameNodes: nodes === before.nodes, edges })),
      'two turned edges: 4 stages updating 10 right, 20 left, 40 left, 30 right in turn'
    ).toEqual([
      { sameNodes: true, edges: [edge('40', 'left', to('30'))] },
      { sameNodes: true, edges: [edge('40', 'left', to('30')), edge('20', 'left', to('10'))] },
      { sameNodes: true, edges: [edge('20', 'left', to('10'))] },
      { sameNodes: true, edges: [edge('20', 'left', to('10')), edge('30', 'right', to('40'))] },
    ]);
  });
});
