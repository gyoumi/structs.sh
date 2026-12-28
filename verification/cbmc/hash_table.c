// CBMC proof for the open addressing tables, by induction on the operations.
//
// The table is well formed, and for every key k, invariant(k): k is in at most
// one bucket, and search finds it exactly when it is in one. Both hold in a new
// table (START) and each operation keeps them, so they hold after any sequence
// of inserts and deletes.
#include SOURCE

int nondet_int(void);

static int any_key(void) {
    int key = nondet_int();
    __CPROVER_assume(key >= 0 && key <= 99);
    return key;
}

static int probe(int key, int i) {
#if defined(LINEAR)
    return (key + i) % CAPACITY;
#elif defined(QUADRATIC)
    return (key + i * i) % CAPACITY;
#elif defined(DOUBLE)
    return (key + i * (7 - key % 7)) % CAPACITY;
#endif
}

static int copies(HashTable ht, int key) {
    int count = 0;
    for (int i = 0; i < CAPACITY; i++)
        if (ht->state[i] == OCCUPIED && ht->keys[i] == key) count++;
    return count;
}

static int well_formed(HashTable ht) {
    if (ht->size != CAPACITY) return 0;
    for (int i = 0; i < CAPACITY; i++) {
        if (ht->state[i] != EMPTY && ht->state[i] != OCCUPIED && ht->state[i] != DELETED) return 0;
        if (ht->keys[i] < 0 || ht->keys[i] > 99) return 0;
    }
    return 1;
}

static int invariant(HashTable ht, int key) {
    int count = copies(ht, key);
    return count <= 1 && search(ht, key) == (count == 1);
}

/** The first bucket the key probes that is empty or deleted, or -1. */
static int first_free_probe(HashTable ht, int key) {
    for (int i = 0; i < CAPACITY; i++)
        if (ht->state[probe(key, i)] != OCCUPIED) return probe(key, i);
    return -1;
}

static int has_free_bucket(HashTable ht) {
    for (int i = 0; i < CAPACITY; i++)
        if (ht->state[i] != OCCUPIED) return 1;
    return 0;
}

int main(void) {
    HashTable ht = create_table();
    int key = any_key();
    int other = any_key();
    __CPROVER_assume(other != key);

#if defined(START)
    __CPROVER_assert(invariant(ht, key) && copies(ht, key) == 0, "a new table is empty");
#else
    for (int i = 0; i < CAPACITY; i++) {
        int state = nondet_int();
        __CPROVER_assume(state == EMPTY || state == OCCUPIED || state == DELETED);
        set(ht, i, any_key(), state);
    }
    __CPROVER_assume(invariant(ht, key) && invariant(ht, other));
    int had_key = copies(ht, key);
    int had_other = copies(ht, other);

#if defined(INSERT)
    int free_probe = first_free_probe(ht, key);
#if !defined(QUADRATIC)
    __CPROVER_assert((free_probe != -1) == has_free_bucket(ht), "the probes reach every bucket");
#endif
    insert(ht, key);
    __CPROVER_assert(copies(ht, key) == (had_key || free_probe != -1),
                     "insert adds the key once, unless every bucket it probes is full");
    __CPROVER_assert(had_key || free_probe == -1 ||
                         (ht->state[free_probe] == OCCUPIED && ht->keys[free_probe] == key),
                     "insert uses the first free bucket it probes");
#elif defined(DELETE)
    delete(ht, key);
    __CPROVER_assert(copies(ht, key) == 0, "delete removes the key");
#endif
    __CPROVER_assert(invariant(ht, key), "search is right about the key afterwards");
    __CPROVER_assert(copies(ht, other) == had_other, "the other keys stay as they were");
    __CPROVER_assert(invariant(ht, other), "search is right about the other keys afterwards");
#endif
    __CPROVER_assert(well_formed(ht), "the size, states and keys are ones the table can have");
}
