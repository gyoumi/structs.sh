import { describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT, heapAt, record } from './__tests__/recordingTestKit';

// The recorder can't tell which struct in a union is in use, so one it knows of through a union
// never takes a heap entry from another, or says what it starts with.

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

  it(
    'stays fast when a union and a static pointer point to the same large array',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct point { int x, y; };', // 2
        'struct cloud { int size; struct point points[20000]; };', // 3
        'union object { struct cloud *cloud; int id; };', // 4
        'int main(void) {', // 5
        '    static struct cloud *cache;', // 6
        '    cache = calloc(1, sizeof(struct cloud));', // 7
        '    union object object = {.cloud = cache};', // 8
        '    for (int i = 0; i < 15; i++) {', // 9
        '        object.cloud->points[i].x = i;', // 10
        '    }', // 11
        '    return object.cloud->size;', // 12
        '}', // 13
      ].join('\n');

      // It takes over 20 seconds if the static pointer has the whole array looked at again.
      const { end, steps } = await record('cloud.c', source);

      expect(end, `cloud.c: how it ended, after ${steps.length} steps`).toEqual({ exitCode: 0 });
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t say what a struct in a union starts with, on any step',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct point { int x, y; };', // 2
        'struct line { struct point start; int length; };', // 3
        'struct shape { int kind; union { int raw; struct line line; }; };', // 4
        'int main(void) {', // 5
        '    struct shape *shape = calloc(1, sizeof(struct shape));', // 6
        '    shape->raw = 7;', // 7
        '    return shape->kind;', // 8
        '}', // 9
      ].join('\n');

      const { steps } = await record('raw.c', source);

      const lineEntries = steps.flatMap(({ heap }) =>
        Object.values(heap).filter(({ typeName }) => typeName === 'struct line')
      );
      expect(lineEntries.length, 'raw.c: steps that show the line in the union').toBeGreaterThan(1);
      expect(
        lineEntries.filter((entry) => 'startsWith' in entry),
        'raw.c: entries for the line that say it starts with a point, though the union holds raw'
      ).toEqual([]);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t keep what a struct in a union starts with once the rest of it is reused',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct point { int x, y; };', // 2
        'struct line { struct point start; int length; };', // 3
        'struct shape { int kind; union { int raw; struct line line; }; };', // 4
        'struct other { int number; };', // 5
        'int main(void) {', // 6
        '    char *pool = calloc(1, sizeof(struct shape));', // 7
        '    struct shape *shape = (struct shape *)pool;', // 8
        '    shape->raw = 7;', // 9
        '    shape = NULL;', // 10
        '    struct other *other = (struct other *)(pool + sizeof(int) + sizeof(struct point));', // 11
        '    other->number = 4;', // 12
        '    return 0;', // 13
        '}', // 14
      ].join('\n');

      expect(
        heapAt(await record('reused.c', source), 13),
        'reused.c line 13: only the other, not a point that the union never held'
      ).toEqual(['struct other {"number":4}']);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t keep what a struct in a union starts with once its block shrinks',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct point { int x, y; };', // 2
        'struct line { struct point start; int length; };', // 3
        'struct shape { int kind; union { int raw; struct line line; }; };', // 4
        'int main(void) {', // 5
        '    struct shape *shape = calloc(1, sizeof(struct shape));', // 6
        '    shape->raw = 7;', // 7
        '    void *small = realloc(shape, sizeof(int) + sizeof(struct point));', // 8
        '    int same = small == (void *)shape;', // 9
        '    shape = NULL;', // 10
        '    return same;', // 11
        '}', // 12
      ].join('\n');

      const recording = await record('cut.c', source);

      expect(recording.end, 'cut.c: realloc shrinks the block where it is').toEqual({
        exitCode: 1,
      });
      expect(
        heapAt(recording, 11),
        'cut.c line 11: nothing, not a point that the union never held'
      ).toEqual([]);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t say what a struct in a union starts with after its block shrinks around it',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct point { int x, y; };', // 2
        'struct line { struct point start; int length; };', // 3
        'struct shape { int kind; union { int raw; struct line line; }; int size; };', // 4
        'int main(void) {', // 5
        '    struct shape *shape = calloc(1, sizeof(struct shape));', // 6
        '    shape->raw = 7;', // 7
        '    void *small = realloc(shape, sizeof(int) + sizeof(struct line));', // 8
        '    int same = small == (void *)shape;', // 9
        '    shape = NULL;', // 10
        '    return same;', // 11
        '}', // 12
      ].join('\n');

      const recording = await record('fits.c', source);

      expect(recording.end, 'fits.c: realloc shrinks the block where it is').toEqual({
        exitCode: 1,
      });
      const last = recording.steps.filter(({ line }) => line === 11).at(-1);
      expect(
        Object.values(last?.heap ?? {}).map(({ typeName, startsWith }) => [typeName, startsWith]),
        'fits.c line 11: only the line, not said to start with a point the union never held'
      ).toEqual([['struct line', undefined]]);
    },
    CLANG_TIMEOUT
  );
});
