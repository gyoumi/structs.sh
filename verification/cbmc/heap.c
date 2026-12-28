// CBMC proof for the heaps: one operation on any valid heap of up to MAX_KEYS
// keys, for any ints. An operation that keeps a heap valid can follow any other.
#include SOURCE

int nondet_int(void);

#if defined(MAX_HEAP)
#define IN_ORDER(parent, child) ((parent) >= (child))
#else
#define IN_ORDER(parent, child) ((parent) <= (child))
#endif

static int is_heap(Heap *h) {
    if (h->size < 0 || h->size > CAPACITY) return 0;
    for (int i = 1; i < CAPACITY; i++)
        if (i < h->size && !IN_ORDER(h->a[(i - 1) / 2], h->a[i])) return 0;
    return 1;
}

static int copies(Heap *h, int key) {
    int count = 0;
    for (int i = 0; i < CAPACITY; i++)
        if (i < h->size && h->a[i] == key) count++;
    return count;
}

int main(void) {
    Heap *h = create_heap();
    __CPROVER_assert(h->size == 0, "a new heap is empty");

    int size = nondet_int();
    __CPROVER_assume(size >= 0 && size <= MAX_KEYS);
    h->size = size;
    for (int i = 0; i < CAPACITY; i++) h->a[i] = nondet_int();
    int any = nondet_int();
    int before = copies(h, any);

#if defined(INSERT)
    __CPROVER_assume(is_heap(h));
    int key = nondet_int();
    insert(h, key);
    __CPROVER_assert(is_heap(h), "insert keeps the heap in order");
    __CPROVER_assert(copies(h, any) == before + (size < CAPACITY && any == key),
                     "insert adds only its key, and nothing when full");
#elif defined(POP)
    __CPROVER_assume(is_heap(h));
    int i = nondet_int();
    __CPROVER_assume(i >= 0 && i < CAPACITY);
    int some_key = h->a[i];
    int popped = pop(h);
    __CPROVER_assert(is_heap(h), "pop keeps the heap in order");
    if (size == 0) {
        __CPROVER_assert(popped == -1 && h->size == 0, "pop on an empty heap returns -1");
    } else {
        __CPROVER_assert(i >= size || IN_ORDER(popped, some_key), "pop returns the best key");
        __CPROVER_assert(copies(h, any) == before - (any == popped), "pop removes only the root");
    }
#elif defined(REBUILD)
    rebuild(h);
    __CPROVER_assert(is_heap(h), "rebuild leaves the keys in this heap's order");
    __CPROVER_assert(copies(h, any) == before && h->size == size, "rebuild keeps every key");
#endif
}
