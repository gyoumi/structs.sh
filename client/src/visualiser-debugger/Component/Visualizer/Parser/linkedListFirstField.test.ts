import { describe, expect, it } from 'vitest';
import { toProgramState } from '@/Services/debugger/formatRecording';
import { CLANG_TIMEOUT, record } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import { DataStructureType, UserAnnotation } from '../../../Types/annotationType';
import { HeapValue, INITIAL_PROGRAM_STATE } from '../../../Types/programState';
import { LinkedListParser } from './linkedListParser';

/** Draws lists of `typeName`, which has an int called `value` and a pointer `next`. */
const drawing = (typeName: `struct ${string}`, value = 'value'): UserAnnotation => ({
  typeAnnotation: {
    [typeName]: {
      typeName,
      type: DataStructureType.LinkedList,
      value: { typeName: 'int', name: value },
      next: { typeName: `${typeName} *`, name: 'next' },
    },
  },
  stackAnnotation: {},
});

/** What the drawing labels its nodes at the first step on `line`. */
const labelsAt = async (
  name: string,
  source: string[],
  line: number,
  annotation: UserAnnotation
) => {
  const code = source.join('\n');
  const { steps } = await record(name, code);
  const step = steps.find((taken) => taken.line === line)!;
  const state = toProgramState({ name, code }, step);
  const drawn = new LinkedListParser().parseState(state, annotation);
  return drawn?.nodes.map(({ label }) => label).sort();
};

describe('LinkedListParser: a struct at the start of another', () => {
  it(
    'draws the nodes that other structs start with, whichever a variable points to',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct item { struct node node; int count; };', // 3
        'int main(void) {', // 4
        '    struct item *last = calloc(1, sizeof(struct item));', // 5
        '    last->node.value = 2;', // 6
        '    struct item *first = calloc(1, sizeof(struct item));', // 7
        '    first->node = (struct node){1, &last->node};', // 8
        '    last = NULL;', // 9
        '    struct node *now = first->node.next;', // 10
        '    return now->value - 2;', // 11
        '}', // 12
      ];

      expect(
        await labelsAt('items.c', source, 11, drawing('struct node')),
        'items.c line 11: the nodes of both items, though first points to an item and now to a node'
      ).toEqual(['1', '2']);
    },
    CLANG_TIMEOUT
  );

  it(
    'keeps drawing a node while a variable points to the struct it starts with',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct pair { int first, second; };', // 2
        'struct node { struct pair pair; int value; struct node *next; };', // 3
        'int main(void) {', // 4
        '    struct node *last = calloc(1, sizeof(struct node));', // 5
        '    last->value = 2;', // 6
        '    struct node *first = calloc(1, sizeof(struct node));', // 7
        '    *first = (struct node){{8, 9}, 1, last};', // 8
        '    struct pair *pair = &first->pair;', // 9
        '    return pair->first - 8;', // 10
        '}', // 11
      ];

      expect(
        await labelsAt('pairs.c', source, 10, drawing('struct node')),
        'pairs.c line 10: both nodes, though pair points to the start of the first'
      ).toEqual(['1', '2']);
    },
    CLANG_TIMEOUT
  );

  it(
    'draws a node at the start of arrays and structs inside a struct',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct row { struct node nodes[1][2]; };', // 3
        'struct grid { struct row rows[2]; int size; };', // 4
        'int main(void) {', // 5
        '    struct grid *grid = calloc(1, sizeof(struct grid));', // 6
        '    struct node *nodes = grid->rows[0].nodes[0];', // 7
        '    nodes[0] = (struct node){1, &nodes[1]};', // 8
        '    nodes[1].value = 2;', // 9
        '    nodes = NULL;', // 10
        '    return grid->size;', // 11
        '}', // 12
      ];

      expect(
        await labelsAt('nested.c', source, 11, drawing('struct node')),
        'nested.c line 11: the first node, which starts the grid, and those with addresses of their own'
      ).toEqual(['0', '0', '1', '2']);
    },
    CLANG_TIMEOUT
  );

  it(
    'skips a different struct with the same name as the nodes',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'int main(void) {', // 3
        '    struct node *node = calloc(1, sizeof(struct node));', // 4
        '    node->value = 12;', // 5
        '    {', // 6
        '        struct node { int other; };', // 7
        '        struct box { struct node node; int count; };', // 8
        '        struct box *box = calloc(1, sizeof(struct box));', // 9
        '        return box->count;', // 10
        '    }', // 11
        '}', // 12
      ];

      expect(
        await labelsAt('shadow.c', source, 10, drawing('struct node')),
        'shadow.c line 10: only the node that has a value and a next'
      ).toEqual(['12']);
    },
    CLANG_TIMEOUT
  );

  it(
    'skips a struct with the same name and fields as the nodes, if its next isn’t a pointer',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'typedef struct node { int value, next; } data;', // 2
        'int main(void) {', // 3
        '    struct node { data data; int value; struct node *next; };', // 4
        '    struct node *node = calloc(1, sizeof(struct node));', // 5
        '    node->value = 12;', // 6
        '    node->data.value = 42;', // 7
        '    return node->data.next;', // 8
        '}', // 9
      ];

      expect(
        await labelsAt('same.c', source, 8, drawing('struct node')),
        'same.c line 8: the node, not the data of the same name that it starts with'
      ).toEqual(['12']);
    },
    CLANG_TIMEOUT
  );

  it(
    'skips a struct with the same name as the nodes and a pointer called next, but no value',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'int main(void) {', // 3
        '    struct node *node = calloc(1, sizeof(struct node));', // 4
        '    node->value = 12;', // 5
        '    {', // 6
        '        struct node { void *next; };', // 7
        '        struct box { struct node node; int count; };', // 8
        '        struct box *box = calloc(1, sizeof(struct box));', // 9
        '        return box->count;', // 10
        '    }', // 11
        '}', // 12
      ];

      expect(
        await labelsAt('valueless.c', source, 10, drawing('struct node')),
        'valueless.c line 10: only the node that has a value'
      ).toEqual(['12']);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t draw a node for a struct in a union that holds another',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct point { int x, y; };', // 2
        'struct line { struct point start; int length; struct line *next; };', // 3
        'struct shape { enum { LINE, DOT } kind; union { struct line line; struct point dot; }; };', // 4
        'int main(void) {', // 5
        '    struct shape *shape = calloc(1, sizeof(struct shape));', // 6
        '    shape->kind = DOT;', // 7
        '    shape->dot = (struct point){3, 4};', // 8
        '    return shape->kind;', // 9
        '}', // 10
      ];

      expect(
        await labelsAt('kinds.c', source, 9, drawing('struct line', 'length')),
        'kinds.c line 9: no nodes, as the shape holds a dot and not a line'
      ).toEqual([]);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t draw the node that a struct in a union starts with',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct queue { struct node dummy; struct node *tail; };', // 3
        'struct result { int ok; union { int error; struct queue queue; }; };', // 4
        'int main(void) {', // 5
        '    struct node *first = calloc(1, sizeof(struct node));', // 6
        '    first->value = 42;', // 7
        '    struct result *result = calloc(1, sizeof(struct result));', // 8
        '    result->error = 7;', // 9
        '    return result->ok;', // 10
        '}', // 11
      ];

      expect(
        await labelsAt('result.c', source, 10, drawing('struct node')),
        'result.c line 10: only first’s node, as the result holds an error and not a queue'
      ).toEqual(['42']);
    },
    CLANG_TIMEOUT
  );

  it(
    'skips a struct with the same name as the nodes, if its next points to something else',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'int main(void) {', // 3
        '    struct node *node = calloc(1, sizeof(struct node));', // 4
        '    node->value = 12;', // 5
        '    {', // 6
        '        struct node { int value; struct box *next; };', // 7
        '        struct box { struct node node; int count; };', // 8
        '        struct box *box = calloc(1, sizeof(struct box));', // 9
        '        return box->count;', // 10
        '    }', // 11
        '}', // 12
      ];

      expect(
        await labelsAt('elsewhere.c', source, 10, drawing('struct node')),
        'elsewhere.c line 10: only the node, not the one in the box, whose next points to a box'
      ).toEqual(['12']);
    },
    CLANG_TIMEOUT
  );

  it(
    'skips a struct with the same name as the nodes, if its value has another type',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'int main(void) {', // 3
        '    struct node *node = calloc(1, sizeof(struct node));', // 4
        '    node->value = 12;', // 5
        '    {', // 6
        '        struct node { struct { int toString; } value; struct node *next; };', // 7
        '        struct box { struct node node; int count; };', // 8
        '        struct box *box = calloc(1, sizeof(struct box));', // 9
        '        return box->count;', // 10
        '    }', // 11
        '}', // 12
      ];

      expect(
        await labelsAt('text.c', source, 10, drawing('struct node')),
        'text.c line 10: only the node, not the one in the box, whose value is a struct'
      ).toEqual(['12']);
    },
    CLANG_TIMEOUT
  );

  it('looks inside only the heap entries that could be nodes', () => {
    let read = 0;
    const point = {
      addr: '0x2000',
      typeName: 'struct point',
      get value() {
        read += 1;
        return { x: { typeName: 'int', value: 1 }, y: { typeName: 'int', value: 2 } };
      },
    };
    const node = {
      addr: '0x1000',
      typeName: 'struct node',
      value: {
        value: { typeName: 'int', value: 12 },
        next: { typeName: 'struct node *', value: '0x0' },
      },
    } as unknown as HeapValue;

    const drawn = new LinkedListParser().parseState(
      { ...INITIAL_PROGRAM_STATE, heap: { '0x1000': node, '0x2000': point as HeapValue } },
      drawing('struct node')
    );

    expect(
      drawn?.nodes.map(({ label }) => label),
      'a node and a point on the heap: only the node is drawn'
    ).toEqual(['12']);
    expect(read, 'times the fields of the point were read, which is slow for a large array').toBe(
      0
    );
  });

  it(
    'skips a struct with the same fields as the nodes, but another name',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct ends { int value; struct node *next; };', // 3
        'struct box { struct ends ends; int count; };', // 4
        'int main(void) {', // 5
        '    struct node *node = calloc(1, sizeof(struct node));', // 6
        '    node->value = 12;', // 7
        '    struct box *box = calloc(1, sizeof(struct box));', // 8
        '    return box->count;', // 9
        '}', // 10
      ];

      expect(
        await labelsAt('ends.c', source, 9, drawing('struct node')),
        'ends.c line 9: only the node, not the ends of the box, though they have a value and a next'
      ).toEqual(['12']);
    },
    CLANG_TIMEOUT
  );

  it(
    'skips a whole heap entry with the same name as the nodes, but no value',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'int main(void) {', // 3
        '    struct node *node = calloc(1, sizeof(struct node));', // 4
        '    node->value = 12;', // 5
        '    {', // 6
        '        struct node { struct node *next; };', // 7
        '        struct node *other = calloc(1, sizeof(struct node));', // 8
        '        return other == NULL;', // 9
        '    }', // 10
        '}', // 11
      ];

      expect(
        await labelsAt('alone.c', source, 9, drawing('struct node')),
        'alone.c line 9: only the node that has a value'
      ).toEqual(['12']);
    },
    CLANG_TIMEOUT
  );

  it(
    'skips a whole heap entry with the same name as the nodes, if its next isn’t a pointer',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'int main(void) {', // 3
        '    struct node *node = calloc(1, sizeof(struct node));', // 4
        '    node->value = 12;', // 5
        '    {', // 6
        '        struct node { int value, next; };', // 7
        '        struct node *other = calloc(1, sizeof(struct node));', // 8
        '        return other == NULL;', // 9
        '    }', // 10
        '}', // 11
      ];

      expect(
        await labelsAt('count.c', source, 9, drawing('struct node')),
        'count.c line 9: only the node whose next is a pointer'
      ).toEqual(['12']);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t draw the start of what an out-of-date static pointer found',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct queue { struct node dummy; int count; };', // 3
        'int main(void) {', // 4
        '    struct node *node = calloc(1, sizeof(struct node));', // 5
        '    node->value = 12;', // 6
        '    static struct queue *stale;', // 7
        '    stale = calloc(1, sizeof(struct queue));', // 8
        '    void *old = stale;', // 9
        '    free(stale);', // 10
        '    int *numbers = calloc(3, sizeof(int));', // 11
        '    int same = old == (void *)numbers;', // 12
        '    stale = NULL;', // 13
        '    numbers[0] = 42;', // 14
        '    return same;', // 15
        '}', // 16
      ];

      expect(
        await labelsAt('stale.c', source, 15, drawing('struct node')),
        'stale.c line 15: only the node, as the queue was freed and its memory holds numbers'
      ).toEqual(['12']);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t draw a node from the field after one that a function is given a pointer to',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct queue { struct node dummy; struct node *tail; };', // 3
        'struct graph { struct queue *pending; int *distance; };', // 4
        'void init(struct queue **queue) {', // 5
        '    *queue = calloc(1, sizeof(struct queue));', // 6
        '    (*queue)->tail = &(*queue)->dummy;', // 7
        '}', // 8
        'int main(void) {', // 9
        '    struct graph *graph = calloc(1, sizeof(struct graph));', // 10
        '    graph->distance = calloc(10, sizeof(int));', // 11
        '    graph->distance[0] = 42;', // 12
        '    init(&graph->pending);', // 13
        '    return 0;', // 14
        '}', // 15
      ];

      expect(
        await labelsAt('pending.c', source, 14, drawing('struct node')),
        'pending.c line 14: only the queue’s dummy, as distance is a table of numbers'
      ).toEqual(['0']);
    },
    CLANG_TIMEOUT
  );

  it(
    'draws the node that a struct starts with when only a pointer to a pointer leads to it',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct item { struct node node; int count; };', // 3
        'int main(void) {', // 4
        '    struct item **slot = calloc(1, sizeof(struct item *));', // 5
        '    *slot = calloc(1, sizeof(struct item));', // 6
        '    (*slot)->node.value = 12;', // 7
        '    return (*slot)->count;', // 8
        '}', // 9
      ];

      expect(
        await labelsAt('slot.c', source, 8, drawing('struct node')),
        'slot.c line 8: the node at the start of the item that slot leads to'
      ).toEqual(['12']);
    },
    CLANG_TIMEOUT
  );
});
