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
    'shows the whole struct when only static pointers point to it and its first field',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct pair { int first, second; };', // 2
        'struct box { struct pair pair; int count; };', // 3
        'int main(void) {', // 4
        '    static struct box *box;', // 5
        '    static struct pair *inside;', // 6
        '    box = calloc(1, sizeof(struct box));', // 7
        '    box->count = 2;', // 8
        '    inside = &box->pair;', // 9
        '    return inside->first;', // 10
        '}', // 11
      ].join('\n');

      expect(
        heapAt(await record('statics.c', source), 10),
        'statics.c line 10: the box, though inside points to its first field'
      ).toEqual(['struct box {"pair":{"first":0,"second":0},"count":2}']);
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
});
