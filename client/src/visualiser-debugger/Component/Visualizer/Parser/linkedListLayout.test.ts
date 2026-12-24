import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataStructureType, UserAnnotation } from '../../../Types/annotationType';
import { Addr, ProgramState } from '../../../Types/programState';
import { LinkedListNode } from './linkedListHeap';
import { layOutLinkedLists } from './linkedListLayout';
import { LinkedListParser } from './linkedListParser';

// Where layOutLinkedLists puts each node, for lists that end in NULL (today's
// places, which must not change) and for lists that don't: circles, rows that
// lead into a circle, and lists whose last next points at a node that isn't
// drawn (freed). The rules are "Lists with no end" at the end of section 13 of
// docs/structs-compiler.md.
//
// A node is written `value@address`. Values are unique within a test, so
// places are reported by value. Addresses are hex, as the heap gives them.

const NULL = '0x0' as Addr;

/** A list node: its value, its address, and the address its next holds. */
const node = (data: number, uid: string, next: string): LinkedListNode => ({
  uid: uid as Addr,
  data,
  next: next as Addr,
});

/** The list in words: `1@0x10 -> 2@0x20 -> 1@0x10`, one chain per node with nothing pointing at it. */
const describeNodes = (nodes: LinkedListNode[]): string =>
  nodes
    .map(({ data, uid, next }) => {
      const to = nodes.find((other) => other.uid === next);
      const target = next === NULL ? 'NULL' : to ? `${to.data}@${to.uid}` : `${next} (not drawn)`;
      return `${data}@${uid} -> ${target}`;
    })
    .join(', ');

type Places = Record<string, string>;

/** Each node's place by its value, as "(x, y)", or what layOutLinkedLists threw. */
const placesOf = (nodes: LinkedListNode[]): Places => {
  const nodesByUid = new Map(nodes.map((n) => [n.uid, n]));
  let laidOut: Map<Addr, { x: number; y: number }>;
  try {
    laidOut = layOutLinkedLists(nodes, nodesByUid);
  } catch (error) {
    return { threw: (error as Error).message };
  }
  return Object.fromEntries(
    nodes.map(({ data, uid }) => {
      const place = laidOut.get(uid);
      return [String(data), place ? `(${place.x}, ${place.y})` : 'no place'];
    })
  );
};

/** The numbers out of a place "(x, y)", or NaN if the node has none. */
const xy = (place: string | undefined): [number, number] => {
  const match = /^\((-?[\d.]+), (-?[\d.]+)\)$/.exec(place ?? '');
  return match ? [Number(match[1]), Number(match[2])] : [NaN, NaN];
};

/** `nodes` with each node's next replaced: `{ 3: NULL }` ends the list at 3. */
const withNext = (nodes: LinkedListNode[], nexts: Record<number, string>): LinkedListNode[] =>
  nodes.map((n) =>
    (n.data as number) in nexts ? { ...n, next: nexts[n.data as number] as Addr } : n
  );

/** Every rotation of `nodes`, and each one reversed: the orders the heap could give them in. */
const orders = (nodes: LinkedListNode[]): LinkedListNode[][] =>
  nodes.flatMap((_, i) => {
    const rotated = [...nodes.slice(i), ...nodes.slice(0, i)];
    return [rotated, [...rotated].reverse()];
  });

/** The places of `nodes`, and of `straight` (the same nodes, ending in NULL) that they should equal. */
const samePlaces = (nodes: LinkedListNode[], straight: LinkedListNode[], rule: string) => ({
  actual: placesOf(nodes),
  expected: placesOf(straight),
  message: `${rule}\n  list: ${describeNodes(nodes)}\n  expected the places of: ${describeNodes(straight)}`,
});

describe("lists that end in NULL keep today's places", () => {
  // Worked out from layOutLinkedLists before the fix (git show ff668d91:<this folder>/linkedListLayout.ts),
  // and the same as the places in e2e/fixtures/debugger-steps/. A list is a row 200 apart, its last node at
  // 200 times its length. Each list has a band of its own, its first nodes at y 50, 350, 650 and so on.
  const cases: { name: string; nodes: LinkedListNode[]; places: Places }[] = [
    {
      name: 'one node',
      nodes: [node(1, '0x10', NULL)],
      places: { 1: '(400, 50)' },
    },
    {
      name: '1 -> 2 -> 3',
      nodes: [node(1, '0x10', '0x20'), node(2, '0x20', '0x30'), node(3, '0x30', NULL)],
      places: { 1: '(200, 50)', 2: '(400, 50)', 3: '(600, 50)' },
    },
    {
      name: '1 -> 2 -> 3 given in the heap back to front',
      nodes: [node(3, '0x10', NULL), node(2, '0x20', '0x10'), node(1, '0x30', '0x20')],
      places: { 1: '(200, 50)', 2: '(400, 50)', 3: '(600, 50)' },
    },
    {
      name: 'three lists: 1 -> 2, then 5, then 7',
      nodes: [
        node(1, '0x10', '0x20'),
        node(2, '0x20', NULL),
        node(5, '0x30', NULL),
        node(7, '0x40', NULL),
      ],
      places: { 1: '(200, 50)', 2: '(400, 50)', 5: '(400, 350)', 7: '(400, 650)' },
    },
    {
      name: 'two nodes pointing at one: 1 -> 9 and 2 -> 9',
      nodes: [node(1, '0x10', '0x30'), node(2, '0x20', '0x30'), node(9, '0x30', NULL)],
      places: { 1: '(200, 50)', 2: '(200, 275)', 9: '(400, 162.5)' },
    },
  ];
  it.each(cases)('places $name as before the fix', ({ name, nodes, places }) => {
    expect(
      placesOf(nodes),
      `list ${name} (${describeNodes(nodes)}) ends in NULL, so it keeps the places it had before lists with no end were laid out`
    ).toEqual(places);
  });

  it('places nothing when there are no nodes', () => {
    expect(layOutLinkedLists([], new Map()).size, 'no list nodes on the heap: places given').toBe(
      0
    );
  });
});

describe('a circular list is a row, placed as the same list was before its circle closed', () => {
  it('keeps the places of a list built front to back (addresses going up) when its last node points back at the first', () => {
    const straight = [node(1, '0x10', '0x20'), node(2, '0x20', '0x30'), node(3, '0x30', NULL)];
    const same = samePlaces(
      withNext(straight, { 3: '0x10' }),
      straight,
      'Most nexts in the circle go up in address, so the first node is the lowest address, 1'
    );
    expect(same.actual, same.message).toEqual(same.expected);
  });

  it('keeps the places of a list built back to front (addresses going down) when its last node points back at the first', () => {
    const straight = [node(3, '0x10', NULL), node(2, '0x20', '0x10'), node(1, '0x30', '0x20')];
    const same = samePlaces(
      withNext(straight, { 3: '0x30' }),
      straight,
      'Most nexts in the circle go down in address, so the first node is the highest address, 1'
    );
    expect(same.actual, same.message).toEqual(same.expected);
  });

  it("keeps circular.c's places once 3 points back at 1 (its nodes allocated 3, then 2, then 1)", () => {
    // e2e/programs/circular.c: head = node(1, node(2, node(3, NULL))) runs node(3, ...) first, so 3 has
    // the lowest address. These are the addresses the wasm debugger gives the three mallocs, as in
    // fixtures/wasm-delete-reverse-line24.json, which builds its list the same way.
    const straight = [
      node(1, '0x102a0', '0x10290'),
      node(2, '0x10290', '0x10280'),
      node(3, '0x10280', NULL),
    ];
    const same = samePlaces(
      withNext(straight, { 3: '0x102a0' }),
      straight,
      'circular.c line 20, head->next->next->next = head: the row stays 1, 2, 3 as it was before line 20 ran'
    );
    expect(same.actual, same.message).toEqual(same.expected);
  });

  it('keeps the places of a longer circle built front to back: 1 -> 2 -> 3 -> 4 -> 5 -> 1', () => {
    const straight = [1, 2, 3, 4, 5].map((v) => node(v, `0x${v}0`, v === 5 ? NULL : `0x${v + 1}0`));
    const same = samePlaces(
      withNext(straight, { 5: '0x10' }),
      straight,
      'A circle of five whose nexts mostly go up: the first node is the lowest address, 1'
    );
    expect(same.actual, same.message).toEqual(same.expected);
  });

  it('puts the last node right of the others, so the arrow back to the first goes from the right end to the left', () => {
    const circle = [node(1, '0x10', '0x20'), node(2, '0x20', '0x30'), node(3, '0x30', '0x10')];
    const places = placesOf(circle);
    const [x1, y1] = xy(places[1]);
    const [x2, y2] = xy(places[2]);
    const [x3, y3] = xy(places[3]);
    const where = `circle ${describeNodes(circle)}, placed ${JSON.stringify(places)}`;
    expect(x1 < x2 && x2 < x3, `${where}: x goes up along the row 1, 2, 3`).toBe(true);
    expect([y2, y3], `${where}: 2 and 3 on the same row as 1 (y ${y1})`).toEqual([y1, y1]);
  });
});

describe("a circular list's places don't depend on the order of the nodes in the heap", () => {
  const shapes: { name: string; nodes: LinkedListNode[] }[] = [
    {
      name: 'a circle built front to back',
      nodes: [node(1, '0x10', '0x20'), node(2, '0x20', '0x30'), node(3, '0x30', '0x10')],
    },
    {
      name: 'a circle built back to front',
      nodes: [node(3, '0x10', '0x30'), node(2, '0x20', '0x10'), node(1, '0x30', '0x20')],
    },
    {
      name: 'a row leading into a circle',
      nodes: [
        node(4, '0x08', '0x10'),
        node(1, '0x10', '0x20'),
        node(2, '0x20', '0x30'),
        node(3, '0x30', '0x10'),
      ],
    },
  ];
  it.each(shapes)(
    'places $name the same whichever node the heap gives first',
    ({ name, nodes }) => {
      const first = placesOf(nodes);
      expect(
        Object.keys(first).sort(),
        `${name} (${describeNodes(nodes)}): the nodes given places, placed ${JSON.stringify(first)}`
      ).toEqual(nodes.map((n) => String(n.data)).sort());
      orders(nodes).forEach((order) => {
        expect(
          placesOf(order),
          `${name}: the nodes given in the order ${order.map((n) => `${n.data}@${n.uid}`).join(', ')}, against the order ${nodes.map((n) => `${n.data}@${n.uid}`).join(', ')}`
        ).toEqual(first);
      });
    }
  );
});

describe('a node put into the middle of a circle', () => {
  // 1 -> 2 -> 3 -> 1, built front to back, and a new node 9 at a higher address than all three, put
  // between 2 and 3: first 9 -> 3 (not yet in the circle), then 2 -> 9.
  const circle = [node(1, '0x10', '0x20'), node(2, '0x20', '0x30'), node(3, '0x30', '0x10')];

  it('keeps the row starting at 1 while the new node points into the circle but is not yet in it', () => {
    const nodes = [...circle, node(9, '0x40', '0x30')];
    const places = placesOf(nodes);
    const where = `list ${describeNodes(nodes)} (9 -> 3 before 2 -> 9), placed ${JSON.stringify(places)}`;
    const [x1] = xy(places[1]);
    const [x2] = xy(places[2]);
    const [x3] = xy(places[3]);
    const [x9] = xy(places[9]);
    expect(x1 < x2 && x2 < x3, `${where}: the circle's row still goes 1, 2, 3 from the left`).toBe(
      true
    );
    expect(x9, `${where}: 9 is one place left of 3, which it points at, as 2 is`).toBe(x2);
    expect(
      new Set(Object.values(places)).size,
      `${where}: every node has a place of its own, none on top of another`
    ).toBe(4);
  });

  it('places the circle 1 -> 2 -> 9 -> 3 -> 1 as the row 1 -> 2 -> 9 -> 3 once 2 points at 9', () => {
    const straight = [
      node(1, '0x10', '0x20'),
      node(2, '0x20', '0x40'),
      node(3, '0x30', NULL),
      node(9, '0x40', '0x30'),
    ];
    const same = samePlaces(
      withNext(straight, { 3: '0x10' }),
      straight,
      'As many nexts go up in address as down (1 -> 2 and 2 -> 9 up, 9 -> 3 and 3 -> 1 down), so the first node is the lowest address, 1'
    );
    expect(same.actual, same.message).toEqual(same.expected);
  });
});

describe('rows into circles, nodes pointing at themselves, and circles of two', () => {
  it('places a row leading into a circle, 4 -> 1 -> 2 -> 3 -> 1, as the row 4 -> 1 -> 2 -> 3', () => {
    const straight = [
      node(4, '0x08', '0x10'),
      node(1, '0x10', '0x20'),
      node(2, '0x20', '0x30'),
      node(3, '0x30', NULL),
    ];
    const same = samePlaces(
      withNext(straight, { 3: '0x10' }),
      straight,
      "The row ends at the circle's last node, 3: the circle's nexts mostly go up, so its first node is 1 and its last is 3"
    );
    expect(same.actual, same.message).toEqual(same.expected);
  });

  it('places a node that points at itself as a row of one', () => {
    const same = samePlaces(
      [node(1, '0x10', '0x10')],
      [node(1, '0x10', NULL)],
      'A node that points at itself is a row of one'
    );
    expect(same.actual, same.message).toEqual(same.expected);
  });

  it('keeps the places of a circle of two built front to back: 1 -> 2 -> 1', () => {
    const straight = [node(1, '0x10', '0x20'), node(2, '0x20', NULL)];
    const same = samePlaces(
      withNext(straight, { 2: '0x10' }),
      straight,
      'One next goes up and one down, so the first node is the lowest address, 1'
    );
    expect(same.actual, same.message).toEqual(same.expected);
  });

  it('swaps a circle of two built back to front, 1 -> 2 -> 1 with 2 lower, as the spec says it does', () => {
    const circle = [node(2, '0x10', '0x20'), node(1, '0x20', '0x10')];
    const swapped = [node(2, '0x10', '0x20'), node(1, '0x20', NULL)];
    const same = samePlaces(
      circle,
      swapped,
      'One next goes up and one down, so the first node is the lowest address, 2: the row is 2, 1'
    );
    expect(same.actual, same.message).toEqual(same.expected);
  });
});

describe('a next pointing at a node that is not drawn ends the list, as NULL does', () => {
  it('places 1 -> 2 -> (freed node) as 1 -> 2', () => {
    const straight = [node(1, '0x10', '0x20'), node(2, '0x20', NULL)];
    const same = samePlaces(
      withNext(straight, { 2: '0x30' }),
      straight,
      'A pointer to something that is not drawn, such as a freed node, ends the list as NULL does'
    );
    expect(same.actual, same.message).toEqual(same.expected);
  });

  it('places two lists that both point at the same freed node as two lists, each in its own band', () => {
    const straight = [
      node(1, '0x10', '0x20'),
      node(2, '0x20', NULL),
      node(5, '0x40', '0x50'),
      node(6, '0x50', NULL),
    ];
    const nodes = withNext(straight, { 2: '0x30', 6: '0x30' });
    const same = samePlaces(
      nodes,
      straight,
      'Two lists that both point at the same freed node (0x30) are two lists, placed as the same two lists ending in NULL'
    );
    expect(same.actual, same.message).toEqual(same.expected);
    const places = placesOf(nodes);
    const [, y1] = xy(places[1]);
    const [, y5] = xy(places[5]);
    expect(
      Math.abs(y1 - y5),
      `lists ${describeNodes(nodes)}, placed ${JSON.stringify(places)}: the two rows are a band apart (300), not drawn as one`
    ).toBeGreaterThanOrEqual(300);
  });
});

describe('a circle beside a list with an end', () => {
  it('places both: the circle as its row was before it closed, and the list as before', () => {
    const straight = [
      node(1, '0x10', '0x20'),
      node(2, '0x20', '0x30'),
      node(3, '0x30', NULL),
      node(7, '0x40', '0x50'),
      node(8, '0x50', NULL),
    ];
    const same = samePlaces(
      withNext(straight, { 3: '0x10' }),
      straight,
      'A circle 1 -> 2 -> 3 -> 1 beside the list 7 -> 8: every node is placed, each list in its own band'
    );
    expect(same.actual, same.message).toEqual(same.expected);
  });
});

describe('LinkedListParser draws lists with no end', () => {
  // Hand-written states as the wasm debugger gives them for e2e/programs/circular.c, with the
  // addresses its three mallocs get (3 first, at the lowest). Before the fix, parseState logged
  // "This list has no node with a NULL next" and returned undefined, so the page kept the drawing of
  // the step before (the recording's byHand steps 15 to 21 in e2e/support/debugger-programs.ts).
  const annotation: UserAnnotation = {
    typeAnnotation: {
      'struct node': {
        typeName: 'struct node',
        type: DataStructureType.LinkedList,
        value: { typeName: 'int', name: 'value' },
        next: { typeName: 'struct node *', name: 'next' },
      },
    },
    stackAnnotation: { head: { typeName: 'struct node *' }, curr: { typeName: 'struct node *' } },
  };
  const heapNode = (value: number, addr: string, next: string) => ({
    addr,
    typeName: 'struct node',
    value: {
      value: { typeName: 'int', value },
      next: { typeName: 'struct node *', value: next },
    },
  });
  const stateWith = (
    lineNumber: number,
    nodes: [number, string, string][],
    variables: Record<string, string>
  ): ProgramState => ({
    location: { fileName: 'circular.c', lineText: '', lineNumber, function: 'main' },
    variables: Object.fromEntries(
      Object.entries(variables).map(([name, value], i) => [
        name,
        { addr: `0xffe${i * 4}`, typeName: 'struct node *', value },
      ])
    ),
    heap: Object.fromEntries(nodes.map(([v, addr, next]) => [addr, heapNode(v, addr, next)])),
  });
  const parse = (state: ProgramState, where: string) => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const graph = new LinkedListParser().parseState(state, annotation);
    const logged = errors.mock.calls.map((call) => call.join(' '));
    expect(logged, `${where}: console errors parseState logged`).toEqual([]);
    if (!graph) throw new Error(`${where}: parseState returned undefined instead of a drawing`);
    const label = (uid: string) => graph.cacheEntity[uid]?.label ?? `${uid} (not drawn)`;
    return {
      edges: graph.edges.map((e) => `${label(e.fromNodeUid)} -> ${label(e.toNodeUid)}`).sort(),
      names: graph.pointers.map((p) => `${p.label}: ${label(p.attachedUid)}`).sort(),
      places: Object.fromEntries(graph.nodes.map((n) => [n.label, `(${n.x}, ${n.y})`])),
    };
  };
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('draws circular.c line 22, curr on 2 going round 1 -> 2 -> 3 -> 1, in the places of line 20', () => {
    const open = parse(
      stateWith(
        20,
        [
          [1, '0x102a0', '0x10290'],
          [2, '0x10290', '0x10280'],
          [3, '0x10280', '0x0'],
        ],
        {
          head: '0x102a0',
        }
      ),
      'circular.c stopped on line 20, 1 -> 2 -> 3 -> NULL'
    );
    const where = 'circular.c line 22, 1 -> 2 -> 3 -> 1 with head on 1 and curr on 2';
    const closed = parse(
      stateWith(
        22,
        [
          [1, '0x102a0', '0x10290'],
          [2, '0x10290', '0x10280'],
          [3, '0x10280', '0x102a0'],
        ],
        {
          head: '0x102a0',
          curr: '0x10290',
        }
      ),
      where
    );
    expect(closed.edges, `${where}: arrows drawn, the one back from 3 to 1 included`).toEqual([
      '1 -> 2',
      '2 -> 3',
      '3 -> 1',
    ]);
    expect(closed.names, `${where}: names drawn and the node each is on`).toEqual([
      'curr: 2',
      'head: 1',
    ]);
    expect(
      closed.places,
      `${where}: places, the same as on line 20, before the circle closed`
    ).toEqual(open.places);
  });

  it('draws a list whose last next points at a freed node, 1 -> 2 -> (freed 0x10280), as 1 -> 2', () => {
    const where = 'list 1 -> 2 whose next on 2 still holds the freed node 0x10280';
    const graph = parse(
      stateWith(
        18,
        [
          [1, '0x102a0', '0x10290'],
          [2, '0x10290', '0x10280'],
        ],
        { head: '0x102a0' }
      ),
      where
    );
    expect(graph.edges, `${where}: arrows drawn (none to the freed node)`).toEqual(['1 -> 2']);
    expect(graph.places, `${where}: places, a row like a list ending in NULL`).toEqual({
      1: '(200, 50)',
      2: '(400, 50)',
    });
  });
});
