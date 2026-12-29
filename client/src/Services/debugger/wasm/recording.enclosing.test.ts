import { describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT, heapAt, record } from './__tests__/recordingTestKit';

// A struct and its first field start at the same address, and the heap has one entry for each
// address. The entry is the struct around the field, and its `startsWith` says which field that is.

const BOX = 'struct box {"pair":{"first":7,"second":0},"count":2}';

const cases = [
  {
    behaviour: 'shows the whole struct, though a later variable points to its first field',
    name: 'box.c',
    source: [
      '#include <stdlib.h>', // 1
      'struct pair { int first, second; };', // 2
      'struct box { struct pair pair; int count; };', // 3
      'int main(void) {', // 4
      '    struct box *box = calloc(1, sizeof(struct box));', // 5
      '    box->pair.first = 7;', // 6
      '    box->count = 2;', // 7
      '    struct pair *inside = &box->pair;', // 8
      '    return inside->second;', // 9
      '}', // 10
    ],
    line: 9,
    expected: [BOX],
  },
  {
    behaviour: 'shows the whole struct when the pointer to its first field is declared before it',
    name: 'before.c',
    source: [
      '#include <stdlib.h>', // 1
      'struct pair { int first, second; };', // 2
      'struct box { struct pair pair; int count; };', // 3
      'int main(void) {', // 4
      '    struct pair *inside = NULL;', // 5
      '    struct box *box = calloc(1, sizeof(struct box));', // 6
      '    *box = (struct box){{7, 0}, 2};', // 7
      '    inside = &box->pair;', // 8
      '    return inside->second;', // 9
      '}', // 10
    ],
    line: 9,
    expected: [BOX],
  },
  {
    behaviour: 'shows the whole struct while a function is given its first field',
    name: 'call.c',
    source: [
      '#include <stdlib.h>', // 1
      'struct pair { int first, second; };', // 2
      'struct box { struct pair pair; int count; };', // 3
      'int second(struct pair *inside) {', // 4
      '    return inside->second;', // 5
      '}', // 6
      'int main(void) {', // 7
      '    struct box *box = calloc(1, sizeof(struct box));', // 8
      '    *box = (struct box){{7, 0}, 2};', // 9
      '    return second(&box->pair);', // 10
      '}', // 11
    ],
    line: 5,
    expected: [BOX],
  },
  {
    behaviour: 'keeps showing the whole struct once only its first field is pointed to',
    name: 'kept.c',
    source: [
      '#include <stdlib.h>', // 1
      'struct pair { int first, second; };', // 2
      'struct box { struct pair pair; int count; };', // 3
      'struct pair *make(void) {', // 4
      '    struct box *box = calloc(1, sizeof(struct box));', // 5
      '    *box = (struct box){{7, 0}, 2};', // 6
      '    return &box->pair;', // 7
      '}', // 8
      'int main(void) {', // 9
      '    struct pair *inside = make();', // 10
      '    int second = inside->second;', // 11
      '    return second;', // 12
      '}', // 13
    ],
    line: 12,
    expected: [BOX],
  },
  {
    behaviour: 'shows the outermost struct, through first fields of first fields and an array',
    name: 'deep.c',
    source: [
      '#include <stdlib.h>', // 1
      'struct pair { int first, second; };', // 2
      'struct row { struct pair pairs[2]; };', // 3
      'struct grid { struct row row; int size; };', // 4
      'int main(void) {', // 5
      '    struct pair *pair = NULL;', // 6
      '    struct grid *grid = calloc(1, sizeof(struct grid));', // 7
      '    grid->size = 5;', // 8
      '    struct row *row = &grid->row;', // 9
      '    pair = row->pairs;', // 10
      '    return pair->first;', // 11
      '}', // 12
    ],
    line: 11,
    expected: [
      'struct grid {"row":{"pairs":[{"first":0,"second":0},{"first":0,"second":0}]},"size":5}',
      // The second of the pairs, which has an address of its own.
      'struct pair {"first":0,"second":0}',
    ],
  },
  {
    behaviour:
      'shows the outermost struct, though its inner ones are pointed to before and after it',
    name: 'between.c',
    source: [
      '#include <stdlib.h>', // 1
      'struct pair { int first, second; };', // 2
      'struct row { struct pair pair; int size; };', // 3
      'struct grid { struct row row; int size; };', // 4
      'int main(void) {', // 5
      '    struct row *row = NULL;', // 6
      '    struct grid *grid = calloc(1, sizeof(struct grid));', // 7
      '    row = &grid->row;', // 8
      '    struct pair *pair = &row->pair;', // 9
      '    return pair->first;', // 10
      '}', // 11
    ],
    line: 10,
    expected: ['struct grid {"row":{"pair":{"first":0,"second":0},"size":0},"size":0}'],
  },
  {
    behaviour: 'follows the pointers of the whole struct, and of its first field',
    name: 'links.c',
    source: [
      '#include <stdlib.h>', // 1
      'struct link { struct link *next; };', // 2
      'struct value { int number; };', // 3
      'struct item { struct link link; struct value *value; };', // 4
      'int main(void) {', // 5
      '    struct item *item = calloc(1, sizeof(struct item));', // 6
      '    item->value = calloc(1, sizeof(struct value));', // 7
      '    item->link.next = calloc(1, sizeof(struct link));', // 8
      '    struct link *link = &item->link;', // 9
      '    return link->next == NULL;', // 10
      '}', // 11
    ],
    line: 10,
    expected: [
      expect.stringMatching(
        /^struct item \{"link":\{"next":"0x\w{2,}"\},"value":"0x\w{2,}"\}$/
      ) as string,
      'struct link {"next":"0x0"}',
      'struct value {"number":0}',
    ],
  },
  {
    behaviour: 'shows only the first field once the struct around it no longer fits its block',
    name: 'shrunk.c',
    source: [
      '#include <stdlib.h>', // 1
      'struct pair { int first, second; };', // 2
      'struct box { struct pair pair; int count[8]; };', // 3
      'int main(void) {', // 4
      '    struct box *box = calloc(1, sizeof(struct box));', // 5
      '    box->pair.first = 7;', // 6
      '    struct pair *inside = realloc(box, sizeof(struct pair));', // 7
      '    return inside->second;', // 8
      '}', // 9
    ],
    line: 8,
    expected: ['struct pair {"first":7,"second":0}'],
  },
  {
    behaviour: 'shows only what a variable points to once the struct around it is freed',
    name: 'freed.c',
    source: [
      '#include <stdlib.h>', // 1
      'struct pair { int first, second; };', // 2
      'struct box { struct pair pair; int count; };', // 3
      'int main(void) {', // 4
      '    struct box *box = calloc(1, sizeof(struct box));', // 5
      '    void *old = box;', // 6
      '    free(box);', // 7
      '    box = NULL;', // 8
      '    struct pair *pair = calloc(1, sizeof(struct box));', // 9
      '    return old != (void *)pair;', // 10
      '}', // 11
    ],
    line: 10,
    expected: ['struct pair {"first":0,"second":0}'],
  },
];

describe('recordRun: a heap struct whose first field is a struct', () => {
  it.each(cases)(
    '$behaviour',
    async ({ name, source, line, expected }) => {
      const recording = await record(name, source.join('\n'));

      expect(recording.end, `${name}: how it ended`).toEqual({ exitCode: 0 });
      expect(
        heapAt(recording, line).sort(),
        `${name} line ${line}: the heap, with one entry for a struct and its first field`
      ).toEqual(expected);
    },
    CLANG_TIMEOUT
  );

  it(
    'gives each struct that the whole one starts with, and nothing for one that starts with none',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct pair { int first, second; };', // 2
        'struct row { struct pair pairs[2]; };', // 3
        'struct grid { struct row row; int size; };', // 4
        'struct tail { int size; struct pair pair; };', // 5
        'int main(void) {', // 6
        '    struct grid *grid = calloc(1, sizeof(struct grid));', // 7
        '    grid->row.pairs[0].second = 4;', // 8
        '    struct tail *tail = calloc(1, sizeof(struct tail));', // 9
        '    return tail->size;', // 10
        '}', // 11
      ].join('\n');

      const recording = await record('starts.c', source);

      const step = recording.steps.find(({ line }) => line === 10)!;
      const entryOf = (name: string) => step.heap[step.variables[name].value as string];
      expect(
        entryOf('grid').startsWith,
        'starts.c line 10: the fields that grid and its row start with, and their types, but no values'
      ).toEqual({
        field: 'row',
        typeName: 'struct row',
        fieldTypes: { pairs: 'struct pair [2]' },
        startsWith: {
          field: 'pairs',
          typeName: 'struct pair',
          fieldTypes: { first: 'int', second: 'int' },
        },
      });
      expect(
        'startsWith' in entryOf('tail'),
        'starts.c line 10: tail starts with an int, so its entry should have no startsWith'
      ).toBe(false);
    },
    CLANG_TIMEOUT
  );

  it.each([
    {
      name: 'union.c',
      type: 'union number { struct pair pair; struct decimal decimal; }',
      typeName: 'union number',
      startsWith: undefined,
      why: 'only one of a union’s structs is live',
    },
    {
      name: 'bits.c',
      type: 'union packed { unsigned bits : 3; struct pair pair; }',
      typeName: 'union packed',
      startsWith: undefined,
      why: 'the union may hold its bit-field instead',
    },
    {
      name: 'unnamed.c',
      type: 'union odd { struct pair pair; struct { unsigned : 32; int count; }; }',
      typeName: 'union odd',
      startsWith: undefined,
      why: 'count shares its memory with the pair',
    },
    {
      name: 'padded.c',
      type: 'union wide { struct pair pair; struct { unsigned : 32; unsigned : 32; int count; }; }',
      typeName: 'union wide',
      startsWith: undefined,
      why: 'the union may hold count instead, though it comes after the pair',
    },
    {
      name: 'within.c',
      type: 'struct outer { union { struct pair pair; struct { unsigned : 32; unsigned : 32; int count; }; }; }',
      typeName: 'struct outer',
      startsWith: undefined,
      why: 'the union in the struct may hold count instead',
    },
    {
      name: 'lifted.c',
      type: 'union lifted { struct { struct pair pair; int count; }; int raw; }',
      typeName: 'union lifted',
      startsWith: undefined,
      why: 'the union may hold raw instead of the struct with the pair',
    },
    {
      name: 'named.c',
      type: 'struct holder { union either { struct pair pair; int raw; } either; int count; }',
      typeName: 'struct holder',
      startsWith: 'union either',
      why: 'the holder always has the union, whichever of its fields is in use',
    },
    {
      name: 'inside.c',
      type: 'struct outer { union { struct pair pair; int raw; }; int count; }',
      typeName: 'struct outer',
      startsWith: undefined,
      why: 'raw shares its memory with the pair',
    },
    {
      name: 'empty.c',
      type: 'struct tagged { struct empty tag; struct pair pair; }',
      typeName: 'struct tagged',
      startsWith: 'struct pair',
      why: 'the field before the pair takes no space',
    },
  ])(
    '$name: says what a $typeName starts with, if it’s clear',
    async (example) => {
      const { name, type, typeName, startsWith, why } = example;
      const source = [
        '#include <stdlib.h>', // 1
        'struct pair { int first, second; };', // 2
        'struct decimal { float number; };', // 3
        'struct empty {};', // 4
        `${type};`, // 5
        'int main(void) {', // 6
        `    ${typeName} *made = calloc(1, sizeof(${typeName}));`, // 7
        '    return made == NULL;', // 8
        '}', // 9
      ].join('\n');

      const recording = await record(name, source);

      const entries = Object.values(recording.steps.find(({ line }) => line === 8)!.heap);
      expect(
        entries.map((entry) => [entry.typeName, entry.startsWith?.typeName]),
        `${name} line 8: each heap entry’s type and the type it starts with, as ${why}`
      ).toEqual([[typeName, startsWith]]);
    },
    CLANG_TIMEOUT
  );
});
