import { describe, expect, it } from 'vitest';
import { drawLists } from './drawLists';
import { canonical, faultsOf } from './__tests__/listProperties';
import {
  describeMade,
  type MadeNode,
  madeState,
  NODE_ANNOTATION,
  seeded,
  shuffled,
} from './__tests__/listsTestKit';

// drawLists on random graphs (docs/structs-compiler.md, section 17), made by
// hand because C can't reach this many shapes quickly: up to 12 nodes of
// `struct node { int value; struct node *next; }`, where any next may point at
// any node, itself, NULL or a freed node (an address not on the heap).
// Each graph comes from its seed, so a failure names a graph that can be made
// again.

const GRAPHS = 300;
const FREED = '0xdead0';

type Graph = { seed: number; nodes: MadeNode[]; variables: [string, string][] };

const graphOf = (seed: number): Graph => {
  const random = seeded(seed);
  const count = 1 + Math.floor(random() * 12);
  const addresses = shuffled(
    Array.from({ length: 40 }, (_, i) => `0x${(0x10000 + 16 * i).toString(16)}`),
    random
  ).slice(0, count);
  const nextOf = () => {
    const roll = random();
    if (roll < 0.15) return '0x0';
    if (roll < 0.22) return FREED;
    return addresses[Math.floor(random() * count)];
  };
  const nodes = addresses.map((at, i) => ({ at, value: i + 1, next: nextOf() }));
  const variables = Array.from({ length: Math.floor(random() * 4) }, (_, i): [string, string] => [
    `p${i}`,
    random() < 0.2 ? '0x0' : addresses[Math.floor(random() * count)],
  ]);
  return { seed, nodes, variables };
};

const graphs = Array.from({ length: GRAPHS }, (_, i) => graphOf(1000 + i));
const sizes = graphs.map(({ nodes }) => nodes.length);

const places = (lists: ReturnType<typeof drawLists>) =>
  (lists?.nodes ?? [])
    .map(({ key, x, y }) => `${key}@${x},${y}`)
    .sort()
    .join(' ');

const describeGraph = ({ seed, nodes, variables }: Graph) =>
  `random graph seed ${seed}: ${describeMade(nodes, variables)}`;

describe('drawLists on random graphs', () => {
  it('makes graphs of every size from 1 to 12', () => {
    expect(
      [...new Set(sizes)].sort((a, b) => a - b),
      `the node counts of the ${GRAPHS} random graphs: each of 1 to 12 should come up`
    ).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  });

  it(`keeps every promise of section 17 for ${GRAPHS} graphs`, () => {
    const faults = graphs.flatMap((graph) => {
      const lists = drawLists(madeState(graph.nodes, graph.variables), NODE_ANNOTATION);
      const found = faultsOf(madeState(graph.nodes, graph.variables), NODE_ANNOTATION, lists);
      return found.length === 0 ? [] : [`${describeGraph(graph)}\n    ${found.join('\n    ')}`];
    });
    expect(
      faults.slice(0, 5),
      `${faults.length} of ${GRAPHS} random graphs break a promise (first 5 shown). Each node drawn once; each next that points at a drawn node drawn once as an arrow, and nothing else; no two nodes' centres closer than 52; no two arrows cross (each sampled in pieces of about 2 units); no arrow within 26 of the centre of a node it doesn't join; an arrow from below right of the centre of each node in the rows between, level with it, and from 55 below the node it points at, at least 18 left of its centre (17 with seven to ten arrows into it, 15 with more); and the arrows into a node, leaving out the one back to the start of a circle, arrive 33.5 from its centre at 180° and then every min(45, 65 / k)° towards 115°`
    ).toEqual([]);
  });

  it('gives the same drawing whatever order the heap lists its nodes in', () => {
    const differences = graphs.flatMap((graph) => {
      const first = canonical(drawLists(madeState(graph.nodes, graph.variables), NODE_ANNOTATION));
      const again = canonical(drawLists(madeState(graph.nodes, graph.variables), NODE_ANNOTATION));
      const reordered = shuffled(graph.nodes, seeded(graph.seed + 7));
      const other = canonical(drawLists(madeState(reordered, graph.variables), NODE_ANNOTATION));
      const same = JSON.stringify(first) === JSON.stringify(again);
      const sameReordered = JSON.stringify(first) === JSON.stringify(other);
      if (same && sameReordered) return [];
      return [
        `${describeGraph(graph)}: ${same ? '' : 'a second call differs; '}${sameReordered ? '' : `with the heap in the order ${reordered.map((n) => n.at).join(' ')} it differs`}`,
      ];
    });
    expect(
      differences.slice(0, 5),
      `${differences.length} of ${GRAPHS} random graphs are drawn differently for the same state (first 5 shown), comparing nodes, arrows (with their curves) and names, each sorted by key since the order of the arrays isn't specified`
    ).toEqual([]);
  });

  it('moves no node as a variable walks along the nodes', () => {
    const moves = graphs.flatMap((graph) => {
      const still = drawLists(madeState(graph.nodes), NODE_ANNOTATION);
      return graph.nodes.flatMap(({ at }) => {
        const walked = drawLists(madeState(graph.nodes, [['p', at]]), NODE_ANNOTATION);
        return places(walked) === places(still)
          ? []
          : [
              `${describeGraph({ ...graph, variables: [] })}, p=${at}:\n    without p ${places(still)}\n    with p    ${places(walked)}`,
            ];
      });
    });
    expect(
      moves.slice(0, 5),
      `${moves.length} places moved (first 5 shown) when one pointer variable p was put on a node, in ${GRAPHS} random graphs. No rule looks at variables (section 17), and one name fits under a node without making its row taller`
    ).toEqual([]);
  });

  it('moves nothing when drawn from its own drawing', () => {
    const moves = graphs.flatMap((graph) => {
      const state = madeState(graph.nodes, graph.variables);
      const alone = drawLists(state, NODE_ANNOTATION);
      const again = drawLists(state, NODE_ANNOTATION, alone);
      return places(again) === places(alone)
        ? []
        : [
            `${describeGraph(graph)}:\n    with no previous ${places(alone)}\n    from that        ${places(again)}`,
          ];
    });
    expect(
      moves.slice(0, 5),
      `${moves.length} of ${GRAPHS} random graphs (first 5 shown) moved when drawn again with their own drawing as previous: the chain that went first was on the shared node's row, and the other wasn't, so the same one goes first`
    ).toEqual([]);
  });

  it('keeps every promise, and is the same whatever order the heap is in, drawn from another graph’s drawing', () => {
    const faults = graphs.flatMap((graph, i) => {
      const before = graphs[(i + 1) % GRAPHS];
      const previous = drawLists(madeState(before.nodes, before.variables), NODE_ANNOTATION);
      const state = madeState(graph.nodes, graph.variables);
      const lists = drawLists(state, NODE_ANNOTATION, previous);
      const reordered = drawLists(
        madeState(shuffled(graph.nodes, seeded(graph.seed + 7)), graph.variables),
        NODE_ANNOTATION,
        previous
      );
      const found = faultsOf(state, NODE_ANNOTATION, lists);
      if (JSON.stringify(canonical(lists)) !== JSON.stringify(canonical(reordered)))
        found.push('with the heap in another order it differs');
      return found.length === 0
        ? []
        : [
            `${describeGraph(graph)}, from the drawing of seed ${before.seed}\n    ${found.join('\n    ')}`,
          ];
    });
    expect(
      faults.slice(0, 5),
      `${faults.length} of ${GRAPHS} random graphs (first 5 shown), each drawn from the drawing of the next graph (the addresses come from one pool of 40, so they share some), break a promise of section 17 or differ when the heap is listed in another order`
    ).toEqual([]);
  });

  it('moves nothing when drawn once more from a drawing made from another graph’s', () => {
    const moves = graphs.flatMap((graph, i) => {
      const before = graphs[(i + 1) % GRAPHS];
      const previous = drawLists(madeState(before.nodes, before.variables), NODE_ANNOTATION);
      const state = madeState(graph.nodes, graph.variables);
      const first = drawLists(state, NODE_ANNOTATION, previous);
      const again = drawLists(state, NODE_ANNOTATION, first);
      return places(again) === places(first)
        ? []
        : [
            `${describeGraph(graph)}, first drawn from the drawing of seed ${before.seed}:\n    then  ${places(first)}\n    again ${places(again)}`,
          ];
    });
    expect(
      moves.slice(0, 5),
      `${moves.length} of ${GRAPHS} random graphs (first 5 shown) moved when drawn a second time, from their first drawing, with nothing changed. The first drawing came from the next graph's, so its rows, lists and circles can be in an order addresses wouldn't give; each should stay where it was`
    ).toEqual([]);
  });
});
