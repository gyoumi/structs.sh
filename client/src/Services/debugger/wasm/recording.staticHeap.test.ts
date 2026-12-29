import { describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT, heapAt, record } from './__tests__/recordingTestKit';

// A static pointer can outlive what it points to, so it only adds to the heap: it never changes
// what the other variables, or earlier steps, say is there.

describe('recordRun: the heap that static pointers reach', () => {
  it(
    'shows what a static pointer reaches when no step has seen it before',
    async () => {
      // store doesn't know it's given a node, so the first step where a
      // variable reaches it is in look, through main's head.
      const source = [
        '#include <stdlib.h>', // 1
        '#include <string.h>', // 2
        'struct node { int value; struct node *next; };', // 3
        'void store(void *slot, void *made) { memcpy(slot, &made, sizeof made); }', // 4
        'int look(void) {', // 5
        '    return 0;', // 6
        '}', // 7
        'int main(void) {', // 8
        '    static struct node *head;', // 9
        '    return store(&head, calloc(1, sizeof(struct node))), look();', // 10
        '}', // 11
      ].join('\n');

      const recording = await record('store.c', source);

      expect(
        heapAt(recording, 6),
        'store.c line 6, in look: the node main’s head points to'
      ).toEqual(['struct node {"value":0,"next":"0x0"}']);
    },
    CLANG_TIMEOUT
  );

  it(
    'lets ordinary variables say what is on the heap, when a static pointer disagrees',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct pair { int first, second; };', // 3
        'struct box { struct pair pair; int count; };', // 4
        'int reuse(void) {', // 5
        '    static struct node *stale;', // 6
        '    stale = calloc(1, sizeof(struct node));', // 7
        '    free(stale);', // 8
        '    struct pair *pair = calloc(1, sizeof(struct pair));', // 9
        '    pair->first = 7;', // 10
        '    int same = (void *)stale == (void *)pair;', // 11
        '    free(pair);', // 12
        '    return same;', // 13
        '}', // 14
        'int main(void) {', // 15
        '    int same = reuse();', // 16
        '    struct box *box = calloc(1, sizeof(struct box));', // 17
        '    box->count = 22;', // 18
        '    static struct pair *first;', // 19
        '    first = &box->pair;', // 20
        '    first->first++;', // 21
        '    return same - 1;', // 22
        '}', // 23
      ].join('\n');

      const recording = await record('disagree.c', source);

      expect(
        recording.end,
        'disagree.c: exits with 0 if malloc used the freed node’s memory for the pair'
      ).toEqual({ exitCode: 0 });
      expect(
        heapAt(recording, 12),
        'disagree.c line 12: the pair, though stale still points there as a node'
      ).toEqual(['struct pair {"first":7,"second":0}']);
      expect(
        heapAt(recording, 22),
        'disagree.c line 22: the whole box, though first points to the pair at its start'
      ).toEqual(['struct box {"pair":{"first":1,"second":0},"count":22}']);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t follow a stale one into memory that another variable uses now',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct list { int length; int *items; };', // 3
        'int main(void) {', // 4
        '    static struct node *stale;', // 5
        '    int same;', // 6
        '    stale = calloc(1, sizeof(struct node));', // 7
        '    free(stale);', // 8
        '    {', // 9
        '        struct list *list = calloc(1, sizeof(struct list));', // 10
        '        list->items = calloc(2, sizeof(int));', // 11
        '        list->length = 2;', // 12
        '        same = (void *)stale == (void *)list;', // 13
        '    }', // 14
        '    return same - 1;', // 15
        '}', // 16
      ].join('\n');

      const recording = await record('stale.c', source);

      expect(
        recording.end,
        'stale.c: exits with 0 if malloc used the freed node’s memory for the list'
      ).toEqual({ exitCode: 0 });
      const list = [expect.stringMatching(/^struct list \{"length":2,"items":"0x\w+"\}$/)];
      expect(
        heapAt(recording, 13),
        'stale.c line 13: only the list, and no node where its items are'
      ).toEqual(list);
      expect(
        heapAt(recording, 15),
        'stale.c line 15: the same once list is out of scope, as it isn’t freed'
      ).toEqual(list);
    },
    CLANG_TIMEOUT
  );

  it(
    'keeps a whole struct when only a static pointer to its first field is left',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct pair { int x, y; };', // 2
        'struct box { struct pair start; int size; };', // 3
        'int main(void) {', // 4
        '    static struct pair *origin;', // 5
        '    {', // 6
        '        struct box *box = calloc(1, sizeof(struct box));', // 7
        '        box->size = 22;', // 8
        '        origin = &box->start;', // 9
        '    }', // 10
        '    origin->x++;', // 11
        '    return 0;', // 12
        '}', // 13
      ].join('\n');

      const recording = await record('origin.c', source);

      expect(
        heapAt(recording, 12),
        'origin.c line 12: the box, changed through origin, though box is out of scope'
      ).toEqual(['struct box {"start":{"x":1,"y":0},"size":22}']);
    },
    CLANG_TIMEOUT
  );
});
