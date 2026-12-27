import type { HeapOrder } from '@/visualiser-src/heap-visualiser/util/heapState';

// The code the heap page shows for each operation, written out here so that a change to
// max_heap.c or min_heap.c that a user would see has to be made here too.

const insert = (sign: '>' | '<') => `void insert(Heap *h, int key) {
    if (h->size == CAPACITY) {
        return;
    }
    int i = h->size++;
    h->a[i] = key;
    while (i > 0) {
        int p = (i - 1) / 2;
        if (h->a[i] ${sign} h->a[p]) {
            swap(&h->a[i], &h->a[p]);
            i = p;
        } else {
            break;
        }
    }
}`;

const pop = (sign: '>' | '<') => `int pop(Heap *h) {
    if (h->size == 0) {
        return -1;
    }
    int root = h->a[0];
    h->size--;
    if (h->size == 0) {
        return root;
    }
    h->a[0] = h->a[h->size];
    int i = 0;
    while (2 * i + 1 < h->size) {
        int best = 2 * i + 1;
        int right = best + 1;
        if (right < h->size && h->a[right] ${sign} h->a[best]) {
            best = right;
        }
        if (h->a[best] ${sign} h->a[i]) {
            swap(&h->a[i], &h->a[best]);
            i = best;
        } else {
            break;
        }
    }
    return root;
}`;

const rebuild = (sign: '>' | '<') => `void rebuild(Heap *h) {
    int n = h->size;
    int old[CAPACITY];
    for (int k = 0; k < n; k++) {
        old[k] = h->a[k];
    }
    h->size = 0;
    for (int k = 0; k < n; k++) {
        int i = h->size++;
        h->a[i] = old[k];
        while (i > 0) {
            int p = (i - 1) / 2;
            if (h->a[i] ${sign} h->a[p]) {
                swap(&h->a[i], &h->a[p]);
                i = p;
            } else {
                break;
            }
        }
    }
}`;

export const HEAP_CODE: Record<HeapOrder, Record<'insert' | 'pop' | 'rebuild', string>> = {
  max: { insert: insert('>'), pop: pop('>'), rebuild: rebuild('>') },
  min: { insert: insert('<'), pop: pop('<'), rebuild: rebuild('<') },
};
