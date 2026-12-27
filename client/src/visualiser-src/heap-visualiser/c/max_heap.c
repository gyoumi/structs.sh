#include <stdlib.h>

#define CAPACITY 15

typedef struct heap {
    int *a;
    int size;
} Heap;

//@structs array(Heap, data: a, size: size)

//@structs start(create_heap)
Heap *create_heap(void) {
    Heap *h = malloc(sizeof(Heap));
    h->a = malloc(CAPACITY * sizeof(int));
    h->size = 0;
    return h;
}

static void swap(int *x, int *y) {
    int temp = *x;
    *x = *y;
    *y = temp;
}

//@structs op(append, "Append", h: root, key: int)
void append(Heap *h, int key) {
    h->a[h->size++] = key;
}

//@structs op(insert, "Insert", h: root, key: int)
void insert(Heap *h, int key) {
    if (h->size == CAPACITY) {
        return;
    }
    int i = h->size++;
    h->a[i] = key;
    while (i > 0) {
        int p = (i - 1) / 2;
        if (h->a[i] > h->a[p]) {
            swap(&h->a[i], &h->a[p]);
            i = p;
        } else {
            break;
        }
    }
}

//@structs op(pop, "Pop", h: root)
int pop(Heap *h) {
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
        if (right < h->size && h->a[right] > h->a[best]) {
            best = right;
        }
        if (h->a[best] > h->a[i]) {
            swap(&h->a[i], &h->a[best]);
            i = best;
        } else {
            break;
        }
    }
    return root;
}

//@structs op(rebuild, "Rebuild", h: root)
void rebuild(Heap *h) {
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
            if (h->a[i] > h->a[p]) {
                swap(&h->a[i], &h->a[p]);
                i = p;
            } else {
                break;
            }
        }
    }
}
