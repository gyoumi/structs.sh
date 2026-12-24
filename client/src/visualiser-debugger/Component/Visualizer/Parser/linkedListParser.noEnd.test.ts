import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataStructureType, UserAnnotation } from '../../../Types/annotationType';
import { ProgramState } from '../../../Types/programState';
import { LinkedListParser } from './linkedListParser';

// Lists with no NULL next drawn through LinkedListParser: a circle and a list ending at a freed node.
// The rules are "Lists with no end" at the end of section 13 of docs/structs-compiler.md, and
// linkedListLayout.test.ts checks the layout's places for each of them.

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
