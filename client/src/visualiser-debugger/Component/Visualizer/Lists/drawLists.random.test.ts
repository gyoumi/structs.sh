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

const describeGraph = ({ seed, nodes, variables }: Graph) =>
  `random graph seed ${seed}: ${describeMade(nodes, variables)}`;

/**
 * Whether drawing the graph needs a tie broken (section 17, "When chains are
 * as long as each other"): some node has two nodes pointing into it, neither
 * on a circle with it, with equally long chains leading into them.
 */
const hasTie = ({ nodes }: Graph) => {
  const byAt = new Map(nodes.map((node) => [node.at, node]));
  const onCircle = new Set<string>();
  nodes.forEach((start) => {
    let { at } = start;
    for (let i = 0; i < nodes.length && byAt.has(at); i += 1) at = byAt.get(at)!.next;
    if (!byAt.has(at)) return;
    let walk = at;
    do {
      onCircle.add(walk);
      walk = byAt.get(walk)!.next;
    } while (walk !== at);
  });
  const into = (at: string) => nodes.filter((node) => node.next === at && !onCircle.has(node.at));
  const depth = (at: string): number => 1 + Math.max(0, ...into(at).map((n) => depth(n.at)));
  return nodes.some((node) => {
    const depths = into(node.at).map((n) => depth(n.at));
    return new Set(depths).size < depths.length;
  });
};

describe('drawLists on random graphs', () => {
  it(`keeps every promise of section 17 for ${GRAPHS} graphs`, () => {
    const faults = graphs.flatMap((graph) => {
      const lists = drawLists(madeState(graph.nodes, graph.variables), NODE_ANNOTATION);
      const found = faultsOf(madeState(graph.nodes, graph.variables), NODE_ANNOTATION, lists);
      return found.length === 0 ? [] : [`${describeGraph(graph)}\n    ${found.join('\n    ')}`];
    });
    expect(
      faults.slice(0, 5),
      `${faults.length} of ${GRAPHS} random graphs break a promise (first 5 shown). Each node drawn once; each next that points at a drawn node drawn once as an arrow, and nothing else; no two nodes' centres closer than 52; no two arrows cross (each sampled in pieces of about 2 units); no arrow within 26 of the centre of a node it doesn't join; an arrow from below at least 45 right of the centre of each node in the rows between, level with it; and the arrows into a node, leaving out the one back to the start of a circle, arrive 33.5 from its centre at 180° and then every min(45, 65 / k)° towards 115°`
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

  it('moves no node as a variable walks along the nodes, when no tie needs breaking', () => {
    const untied = graphs.filter((graph) => !hasTie(graph));
    const moves = untied.flatMap((graph) => {
      const still = drawLists(madeState(graph.nodes), NODE_ANNOTATION);
      const places = (lists: typeof still) =>
        (lists?.nodes ?? [])
          .map(({ key, x, y }) => `${key}@${x},${y}`)
          .sort()
          .join(' ');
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
      untied.length,
      `random graphs with no tie to break, out of ${GRAPHS}: too few to say much`
    ).toBeGreaterThanOrEqual(50);
    expect(
      moves.slice(0, 5),
      `${moves.length} places moved (first 5 shown) when one pointer variable p was put on a node, in ${untied.length} random graphs with no tie (no node has two nodes pointing in, off a circle with it, with chains of the same length leading into them). Only a tie looks at variables (section 17), and one name fits under a node without making its row taller`
    ).toEqual([]);
  });
});
