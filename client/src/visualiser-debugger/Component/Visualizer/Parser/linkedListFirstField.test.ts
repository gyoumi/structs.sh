import { describe, expect, it } from 'vitest';
import { toProgramState } from '@/Services/debugger/formatRecording';
import { CLANG_TIMEOUT, record } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import { DataStructureType, UserAnnotation } from '../../../Types/annotationType';
import { LinkedListParser } from './linkedListParser';

/** Draws lists of `typeName`, which has an int `value` and a pointer `next`. */
const drawing = (typeName: `struct ${string}`): UserAnnotation => ({
  typeAnnotation: {
    [typeName]: {
      typeName,
      type: DataStructureType.LinkedList,
      value: { typeName: 'int', name: 'value' },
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
});
