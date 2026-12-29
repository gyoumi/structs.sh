import { describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT, heapAt, record } from './__tests__/recordingTestKit';

// When the heap entry for a struct and its first field changes from one to the other.

describe('recordRun: whether a heap entry is a struct or the one it starts with', () => {
  it(
    'doesn’t let an out-of-date static pointer say that a new struct is a larger one',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct pair { int first, second; };', // 2
        'struct box { struct pair pair; int count; };', // 3
        'int main(void) {', // 4
        '    static struct box *stale;', // 5
        '    stale = calloc(1, sizeof(struct box));', // 6
        '    void *old = stale;', // 7
        '    free(stale);', // 8
        '    struct pair *pairs = calloc(3, sizeof(struct pair));', // 9
        '    pairs->first = 5;', // 10
        '    int same = old == (void *)pairs;', // 11
        '    stale = NULL;', // 12
        '    return same;', // 13
        '}', // 14
      ].join('\n');

      const recording = await record('stale.c', source);

      expect(recording.end, 'stale.c: calloc gives the freed memory out again').toEqual({
        exitCode: 1,
      });
      expect(
        [11, 13].map((line) => heapAt(recording, line)),
        'stale.c lines 11 and 13: the pair that pairs points to, before and after stale is cleared'
      ).toEqual([['struct pair {"first":5,"second":0}'], ['struct pair {"first":5,"second":0}']]);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t let an out-of-date static pointer change what another static pointer found',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct pair { int first, second; };', // 2
        'struct box { struct pair pair; int count; };', // 3
        'int main(void) {', // 4
        '    static struct box *stale;', // 5
        '    static struct pair *pairs;', // 6
        '    stale = calloc(1, sizeof(struct box));', // 7
        '    void *old = stale;', // 8
        '    free(stale);', // 9
        '    pairs = calloc(3, sizeof(struct pair));', // 10
        '    pairs->first = 5;', // 11
        '    int same = old == (void *)pairs;', // 12
        '    stale = NULL;', // 13
        '    return same;', // 14
        '}', // 15
      ].join('\n');

      const recording = await record('statics.c', source);

      expect(recording.end, 'statics.c: calloc gives the freed memory out again').toEqual({
        exitCode: 1,
      });
      expect(
        [12, 14].map((line) => heapAt(recording, line)),
        'statics.c lines 12 and 14: the pair that pairs points to, before and after stale is cleared'
      ).toEqual([['struct pair {"first":5,"second":0}'], ['struct pair {"first":5,"second":0}']]);
    },
    CLANG_TIMEOUT
  );

  it(
    'keeps the struct that another starts with once the rest of it is reused',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct row { struct node node; int size; };', // 3
        'struct grid { struct row row; int count; };', // 4
        'struct other { int number; };', // 5
        'int main(void) {', // 6
        '    char *pool = calloc(1, sizeof(struct grid));', // 7
        '    struct grid *grid = (struct grid *)pool;', // 8
        '    grid->row.node.value = 13;', // 9
        '    grid = NULL;', // 10
        '    struct other *other = (struct other *)(pool + sizeof(struct node));', // 11
        '    other->number = 4;', // 12
        '    return 0;', // 13
        '}', // 14
      ].join('\n');

      const recording = await record('tail.c', source);

      expect(
        heapAt(recording, 13).sort(),
        'tail.c line 13: the node that starts the row that starts the grid, and what overwrote the size'
      ).toEqual(['struct node {"value":13,"next":"0x0"}', 'struct other {"number":4}']);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t show what an out-of-date static pointer’s struct starts with',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct pair { int first, second; };', // 2
        'struct box { struct pair pair; int count; };', // 3
        'struct other { int number; };', // 4
        'int main(void) {', // 5
        '    static struct box *stale;', // 6
        '    stale = calloc(1, sizeof(struct box));', // 7
        '    void *old = stale;', // 8
        '    free(stale);', // 9
        '    char *pool = calloc(1, sizeof(struct box));', // 10
        '    struct other *other = (struct other *)(pool + sizeof(struct pair));', // 11
        '    other->number = 4;', // 12
        '    return old == (void *)pool;', // 13
        '}', // 14
      ].join('\n');

      const recording = await record('gone.c', source);

      expect(recording.end, 'gone.c: calloc gives the freed memory out again').toEqual({
        exitCode: 1,
      });
      expect(
        heapAt(recording, 13),
        'gone.c line 13: only what other points to, as it’s where stale’s count was'
      ).toEqual(['struct other {"number":4}']);
    },
    CLANG_TIMEOUT
  );

  it(
    'keeps the largest struct that still fits when a block shrinks',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct pair { int first, second; };', // 2
        'struct row { struct pair pair; int size; };', // 3
        'struct grid { struct row row; int cells[64]; };', // 4
        'int main(void) {', // 5
        '    struct grid *grid = calloc(1, sizeof(struct grid));', // 6
        '    grid->row.size = 7;', // 7
        '    void *raw = grid;', // 8
        '    grid = NULL;', // 9
        '    void *row = realloc(raw, sizeof(struct row));', // 10
        '    int moved = row != raw;', // 11
        '    void *pair = realloc(row, sizeof(struct pair));', // 12
        '    return moved + (pair != row);', // 13
        '}', // 14
      ].join('\n');

      const recording = await record('shrink.c', source);

      expect(recording.end, 'shrink.c: realloc leaves the block where it is').toEqual({
        exitCode: 0,
      });
      expect(
        [11, 13].map((line) => heapAt(recording, line)),
        'shrink.c lines 11 and 13: the row the grid starts with, then the pair the row starts with'
      ).toEqual([
        ['struct row {"pair":{"first":0,"second":0},"size":7}'],
        ['struct pair {"first":0,"second":0}'],
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t bring the whole struct back when a block shrinks and grows again at once',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct pair { int first, second; };', // 2
        'struct box { struct pair pair; int cells[64]; };', // 3
        'int main(void) {', // 4
        '    struct box *box = calloc(1, sizeof(struct box));', // 5
        '    box->pair.first = 7;', // 6
        '    void *raw = box;', // 7
        '    box = NULL;', // 8
        '    void *grown = realloc(realloc(raw, sizeof(struct pair)), sizeof(struct box));', // 9
        '    return grown != raw;', // 10
        '}', // 11
      ].join('\n');

      const recording = await record('grown.c', source);

      expect(recording.end, 'grown.c: realloc leaves the block where it is').toEqual({
        exitCode: 0,
      });
      expect(
        heapAt(recording, 10),
        'grown.c line 10: only the pair, as the rest of the box was given up'
      ).toEqual(['struct pair {"first":7,"second":0}']);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t record the values of the struct that a large one starts with twice',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct grid { int cells[100][100]; };', // 2
        'struct game { struct grid grid; int moves; };', // 3
        'int main(void) {', // 4
        '    struct game *game = calloc(1, sizeof(struct game));', // 5
        '    for (int i = 0; i < 100; i++) {', // 6
        '        game->moves++;', // 7
        '    }', // 8
        '    return game->moves - 100;', // 9
        '}', // 10
      ].join('\n');

      // A step where the game changed takes about 20 kB, or twice that with the grid recorded twice.
      const { end, steps } = await record('large.c', source, { sizeLimit: 3_000_000 });

      expect(end, `large.c: how it ended, after ${steps.length} steps in at most 3 MB`).toEqual({
        exitCode: 0,
      });
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t keep the start of what an out-of-date static pointer found once its block shrinks',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct pair { int first, second; };', // 2
        'struct box { struct pair pair; int count; };', // 3
        'int main(void) {', // 4
        '    static struct box *stale;', // 5
        '    stale = calloc(1, sizeof(struct box));', // 6
        '    void *old = stale;', // 7
        '    free(stale);', // 8
        '    int *numbers = calloc(3, sizeof(int));', // 9
        '    int same = old == (void *)numbers;', // 10
        '    stale = NULL;', // 11
        '    numbers[0] = 42;', // 12
        '    numbers = realloc(numbers, 2 * sizeof(int));', // 13
        '    same += old == (void *)numbers;', // 14
        '    return same;', // 15
        '}', // 16
      ].join('\n');

      const recording = await record('numbers.c', source);

      expect(recording.end, 'numbers.c: calloc and realloc both use the freed memory').toEqual({
        exitCode: 2,
      });
      expect(
        heapAt(recording, 15),
        'numbers.c line 15: no structs, as the box was freed and the block holds numbers'
      ).toEqual([]);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t keep the start of what an out-of-date static pointer found once the rest is reused',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct pair { int first, second; };', // 2
        'struct box { struct pair pair; int count; };', // 3
        'struct other { int number; };', // 4
        'int main(void) {', // 5
        '    static struct box *stale;', // 6
        '    stale = calloc(1, sizeof(struct box));', // 7
        '    void *old = stale;', // 8
        '    free(stale);', // 9
        '    char *pool = calloc(1, sizeof(struct box));', // 10
        '    int same = old == (void *)pool;', // 11
        '    stale = NULL;', // 12
        '    struct other *other = (struct other *)(pool + sizeof(struct pair));', // 13
        '    other->number = 4;', // 14
        '    return same;', // 15
        '}', // 16
      ].join('\n');

      const recording = await record('pool.c', source);

      expect(recording.end, 'pool.c: calloc gives the freed memory out again').toEqual({
        exitCode: 1,
      });
      expect(
        heapAt(recording, 15),
        'pool.c line 15: only the other, not the pair of the box that was freed'
      ).toEqual(['struct other {"number":4}']);
    },
    CLANG_TIMEOUT
  );

  it(
    'stays fast when a variable and a static pointer point to the same large array',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct point { int x, y; };', // 2
        'struct cloud { int size; struct point points[20000]; };', // 3
        'int main(void) {', // 4
        '    static struct cloud *cache;', // 5
        '    cache = calloc(1, sizeof(struct cloud));', // 6
        '    struct cloud *cloud = cache;', // 7
        '    for (int i = 0; i < 15; i++) {', // 8
        '        cloud->points[i].x = i;', // 9
        '    }', // 10
        '    return cloud->size;', // 11
        '}', // 12
      ].join('\n');

      // It runs out of time if the static pointer has the whole array looked at again.
      const { end, steps } = await record('cache.c', source);

      expect(end, `cache.c: how it ended, after ${steps.length} steps`).toEqual({ exitCode: 0 });
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t let what the field after a pointer points to pass for a larger struct',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct pair { int x, y; };', // 2
        'struct node { struct pair pair; struct node *next; };', // 3
        'struct data { struct node *head; struct pair *pairs; };', // 4
        'int main(void) {', // 5
        '    struct node **slot = NULL;', // 6
        '    struct data *data = calloc(1, sizeof(struct data));', // 7
        '    data->pairs = calloc(2, sizeof(struct pair));', // 8
        '    data->pairs[1].x = 12;', // 9
        '    slot = &data->head;', // 10
        '    *slot = calloc(1, sizeof(struct node));', // 11
        '    slot = &(*slot)->next;', // 12
        '    return *slot != NULL;', // 13
        '}', // 14
      ].join('\n');

      const recording = await record('push.c', source);

      expect(
        [11, 13].map((line) =>
          heapAt(recording, line).filter((entry) => !/^struct data /.test(entry))
        ),
        'push.c lines 11 and 13: the pairs next to head aren’t a node, while slot points to head or after'
      ).toEqual([
        ['struct pair {"x":0,"y":0}'],
        expect.arrayContaining(['struct pair {"x":0,"y":0}']),
      ]);
    },
    CLANG_TIMEOUT
  );
});
