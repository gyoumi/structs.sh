import { describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT, heapAt, record } from './__tests__/recordingTestKit';

// The recorder can't tell which struct in a union is in use, so one it only knows of through a
// union never takes a heap entry from another.

describe('recordRun: heap structs that share memory in a union', () => {
  it(
    'doesn’t let one struct in a union replace another',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct point { int x, y; };', // 2
        'struct line { struct point start; int length; };', // 3
        'struct shape { int kind; union { struct line line; struct point dot; }; };', // 4
        'int main(void) {', // 5
        '    struct shape *shape = calloc(1, sizeof(struct shape));', // 6
        '    shape->dot = (struct point){3, 4};', // 7
        '    return shape->kind;', // 8
        '}', // 9
      ].join('\n');

      expect(
        heapAt(await record('shape.c', source), 8),
        'shape.c line 8: the shape, and the dot in its union, not a line made of the dot'
      ).toEqual([
        'struct shape {"kind":0,"line":{"start":{"x":3,"y":4},"length":0},"dot":{"x":3,"y":4}}',
        'struct point {"x":3,"y":4}',
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t let a struct further inside one in a union replace another',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct point { int x, y; };', // 2
        'struct edge { struct point start; int length; };', // 3
        'struct face { struct edge edges[1]; int sides; };', // 4
        'struct shape { int kind; union { struct face face; struct point dot; }; };', // 5
        'int main(void) {', // 6
        '    struct shape *shape = calloc(1, sizeof(struct shape));', // 7
        '    shape->dot = (struct point){3, 4};', // 8
        '    return shape->kind;', // 9
        '}', // 10
      ].join('\n');

      expect(
        heapAt(await record('deep.c', source), 9),
        'deep.c line 9: the shape, and the dot in its union, not a face or an edge made of the dot'
      ).toEqual([expect.stringMatching(/^struct shape /), 'struct point {"x":3,"y":4}']);
    },
    CLANG_TIMEOUT
  );

  it(
    'shows the struct in a union that a variable points to',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct point { int x, y; };', // 2
        'struct line { struct point start; int length; };', // 3
        'struct shape { int kind; union { struct line line; struct point dot; }; };', // 4
        'int main(void) {', // 5
        '    struct line *line = NULL;', // 6
        '    struct shape *shape = calloc(1, sizeof(struct shape));', // 7
        '    line = &shape->line;', // 8
        '    line->length = 5;', // 9
        '    return shape->kind;', // 10
        '}', // 11
      ].join('\n');

      expect(
        heapAt(await record('pointed.c', source), 10).sort(),
        'pointed.c line 10: the line that line points to, not the dot that shares its memory'
      ).toEqual([
        'struct line {"start":{"x":0,"y":0},"length":5}',
        expect.stringMatching(/^struct shape /),
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t let what a struct in a union starts with replace another, once it’s overwritten',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct point { int x, y; };', // 2
        'struct edge { struct point start; int length; };', // 3
        'struct face { struct edge edge; int sides; };', // 4
        'struct other { int number; };', // 5
        'struct spare { struct point unused; int gap; struct other other; };', // 6
        'struct shape { int kind; union { struct face face; struct spare spare; }; };', // 7
        'int main(void) {', // 8
        '    struct shape *shape = calloc(1, sizeof(struct shape));', // 9
        '    struct point *dot = &shape->spare.unused;', // 10
        '    struct other *other = &shape->spare.other;', // 11
        '    shape = NULL;', // 12
        '    return dot->x + other->number;', // 13
        '}', // 14
      ].join('\n');

      expect(
        heapAt(await record('parts.c', source), 13).sort(),
        'parts.c line 13: the shape, and only the dot and the other that its spare holds'
      ).toEqual([
        'struct other {"number":0}',
        'struct point {"x":0,"y":0}',
        expect.stringMatching(/^struct shape /),
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    'keeps showing the struct that a variable points to, though a larger one took its place before',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct point { int x, y; };', // 2
        'struct line { struct point start; int length; };', // 3
        'struct shape { int kind; union { struct point dot; struct line line; }; };', // 4
        'int main(void) {', // 5
        '    struct shape *shape = calloc(1, sizeof(struct shape));', // 6
        '    shape->dot = (struct point){3, 4};', // 7
        '    struct point *dot = &shape->dot;', // 8
        '    return dot->x - 3;', // 9
        '}', // 10
      ].join('\n');

      expect(
        heapAt(await record('before.c', source), 9).sort(),
        'before.c line 9: the shape, and the dot that dot points to'
      ).toEqual(['struct point {"x":3,"y":4}', expect.stringMatching(/^struct shape /)]);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t let what one pointer in a union points to replace what another does',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct point { int x, y; };', // 2
        'struct line { struct point start; int length; };', // 3
        'struct shape { int kind; union { struct line *line; struct point *dots; }; };', // 4
        'int main(void) {', // 5
        '    struct shape shape = {1, .dots = calloc(2, sizeof(struct point))};', // 6
        '    shape.dots[1].x = 7;', // 7
        '    return shape.dots[0].x;', // 8
        '}', // 9
      ].join('\n');

      expect(
        heapAt(await record('pointers.c', source), 8),
        'pointers.c line 8: the first dot, not a line made of both dots'
      ).toEqual(['struct point {"x":0,"y":0}']);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t let what a table of pointers in a union points to replace what another does',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct point { int x, y; };', // 2
        'struct line { struct point start; int length; };', // 3
        'struct shape { int kind; union { struct line **lines; struct point **dots; }; };', // 4
        'int main(void) {', // 5
        '    struct shape shape = {1, .dots = calloc(1, sizeof(struct point *))};', // 6
        '    shape.dots[0] = calloc(2, sizeof(struct point));', // 7
        '    shape.dots[0][1].x = 7;', // 8
        '    return shape.dots[0][0].x;', // 9
        '}', // 10
      ].join('\n');

      expect(
        heapAt(await record('tables.c', source), 9),
        'tables.c line 9: the first dot, not a line made of both dots'
      ).toEqual(['struct point {"x":0,"y":0}']);
    },
    CLANG_TIMEOUT
  );

  it(
    'shows what a variable’s table of pointers points to, though a union has the same table',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct point { int x, y; };', // 2
        'struct line { struct point start; int length; };', // 3
        'struct shape { int kind; union { struct line **lines; int raw; }; };', // 4
        'int main(void) {', // 5
        '    struct line **lines = calloc(1, sizeof(struct line *));', // 6
        '    struct shape shape = {0, .lines = lines};', // 7
        '    lines[0] = calloc(1, sizeof(struct line));', // 8
        '    struct point *start = &lines[0]->start;', // 9
        '    return start->x + shape.kind;', // 10
        '}', // 11
      ].join('\n');

      expect(
        heapAt(await record('table.c', source), 10),
        'table.c line 10: the whole line, as lines points to it, though start points to its first field'
      ).toEqual(['struct line {"start":{"x":0,"y":0},"length":0}']);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t let what’s left of a struct in a union after its block shrinks replace another',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct point { int x, y; };', // 2
        'struct line { struct point start; int length; };', // 3
        'struct face { struct line edge; int sides; };', // 4
        'struct shape { int kind; union { struct point dot; struct face face; }; };', // 5
        'int main(void) {', // 6
        '    struct shape *shape = calloc(1, sizeof(struct shape));', // 7
        '    shape->dot.x = 3;', // 8
        '    char *raw = realloc(shape, sizeof(int) + sizeof(struct line));', // 9
        '    shape = NULL;', // 10
        '    struct point *dot = (struct point *)(raw + sizeof(int));', // 11
        '    return dot->x - 3;', // 12
        '}', // 13
      ].join('\n');

      expect(
        heapAt(await record('shrunk.c', source), 12),
        'shrunk.c line 12: the dot, not a line made of it'
      ).toEqual(['struct point {"x":3,"y":0}']);
    },
    CLANG_TIMEOUT
  );

  it(
    'stays fast with a large array of structs in a union',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct point { int x, y; };', // 2
        'struct shape { int kind; union { struct point points[20000]; double angles[20000]; }; };', // 3
        'int main(void) {', // 4
        '    struct shape *shape = calloc(1, sizeof(struct shape));', // 5
        '    for (int i = 0; i < 15; i++) {', // 6
        '        shape->points[i].x = i;', // 7
        '    }', // 8
        '    return shape->kind;', // 9
        '}', // 10
      ].join('\n');

      // It takes about 20 seconds if each point is compared with those before it.
      const { end, steps } = await record('points.c', source);

      expect(end, `points.c: how it ended, after ${steps.length} steps`).toEqual({ exitCode: 0 });
    },
    CLANG_TIMEOUT
  );
});
