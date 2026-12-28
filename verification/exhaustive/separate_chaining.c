// Inserts up to MAX_KEYS of KEYS in every order, then inserts, searches for and
// deletes each key, and compares the table with arrays. Then does the same on
// one chain of every length a bucket can have.
#include "support.h"
#include SOURCE

#define MAX_KEYS 6
// The page's keys are 0 to 99, so bucket 0 can have ten: 0, 11, ... 99.
#define LONGEST_CHAIN 10

struct model {
    int keys[CAPACITY][LONGEST_CHAIN];
    int length[CAPACITY];
};

// Four that share the first bucket, two that share the last, and two in between.
static const int KEYS[] = {0, 11, 22, 99, 10, 98, 5, 16};
#define KEY_COUNT ((int)(sizeof(KEYS) / sizeof(KEYS[0])))

static long cases;

static int find(const struct model *model, int key) {
    int b = key % CAPACITY;
    for (int i = 0; i < model->length[b]; i++)
        if (model->keys[b][i] == key) return i;
    return -1;
}

static void model_insert(struct model *model, int key) {
    int b = key % CAPACITY;
    if (find(model, key) == -1) model->keys[b][model->length[b]++] = key;
}

static void model_delete(struct model *model, int key) {
    int b = key % CAPACITY;
    int at = find(model, key);
    if (at == -1) return;
    model->length[b]--;
    memmove(&model->keys[b][at], &model->keys[b][at + 1], (size_t)(model->length[b] - at) * sizeof(int));
}

static _Noreturn void fail(const char *operation, int key, const int order[], int count) {
    fprintf(stderr, "%s %d went wrong\n", operation, key);
    print_values(stderr, "  keys inserted before it, in order:", order, count);
    exit(1);
}

static void check(HashTable ht, const struct model *expected, const char *operation, int key,
                  const int order[], int count) {
    int nodes = 0;
    for (int b = 0; b < CAPACITY; b++) {
        struct node *node = ht->chains[b];
        int matched = 0;
        while (node != NULL && matched < expected->length[b] && node->key == expected->keys[b][matched]) {
            node = node->next;
            matched++;
        }
        if (node != NULL || matched != expected->length[b]) {
            fprintf(stderr, "bucket %d is wrong after its first %d keys\n", b, matched);
            print_values(stderr, "  expected:", expected->keys[b], expected->length[b]);
            fail(operation, key, order, count);
        }
        nodes += matched;
    }
    if (live_blocks != nodes + 1) {
        fprintf(stderr, "%ld nodes allocated, but the table has %d\n", live_blocks - 1, nodes);
        fail(operation, key, order, count);
    }
    if (ht->size != CAPACITY) fail("the table's size changed:", key, order, count);
    cases++;
}

static HashTable table_of(const int order[], int count) {
    HashTable ht = create_table();
    for (int i = 0; i < count; i++) insert(ht, order[i]);
    return ht;
}

static void free_table(HashTable ht) {
    for (int b = 0; b < CAPACITY; b++)
        while (ht->chains[b] != NULL) {
            struct node *next = ht->chains[b]->next;
            free(ht->chains[b]);
            ht->chains[b] = next;
        }
    free(ht);
}

// The page builds a saved table by pushing each chain's keys, last one first.
static void check_push(const struct model *model, const int order[], int count) {
    HashTable ht = create_table();
    for (int b = 0; b < CAPACITY; b++)
        for (int i = model->length[b] - 1; i >= 0; i--) push(ht, b, model->keys[b][i]);
    check(ht, model, "pushing the same table, buckets:", CAPACITY, order, count);
    free_table(ht);
}

static void check_operations(const int order[], int count, const int keys[], int key_count) {
    struct model before = {0};
    for (int i = 0; i < count; i++) model_insert(&before, order[i]);
    check_push(&before, order, count);

    for (int i = 0; i < key_count; i++) {
        int key = keys[i];

        HashTable ht = table_of(order, count);
        check(ht, &before, "building the table, before", key, order, count);
        if (search(ht, key) != (find(&before, key) != -1)) fail("search", key, order, count);
        check(ht, &before, "search", key, order, count);

        struct model after = before;
        model_insert(&after, key);
        insert(ht, key);
        check(ht, &after, "insert", key, order, count);
        free_table(ht);

        ht = table_of(order, count);
        after = before;
        model_delete(&after, key);
        delete(ht, key);
        check(ht, &after, "delete", key, order, count);
        free_table(ht);
    }
}

static void check_every_order(int order[], int count) {
    check_operations(order, count, KEYS, KEY_COUNT);
    if (count == MAX_KEYS) return;
    for (int i = 0; i < KEY_COUNT; i++) {
        bool used = false;
        for (int j = 0; j < count; j++) used = used || order[j] == KEYS[i];
        if (used) continue;
        order[count] = KEYS[i];
        check_every_order(order, count + 1);
    }
}

int main(void) {
    int order[MAX_KEYS];
    check_every_order(order, 0);

    int chain[LONGEST_CHAIN];
    for (int i = 0; i < LONGEST_CHAIN; i++) chain[i] = i * CAPACITY;
    for (int length = 0; length <= LONGEST_CHAIN; length++)
        check_operations(chain, length, chain, LONGEST_CHAIN);

    // Every key the page takes goes in its own bucket.
    for (int key = 0; key < 100; key++) check_operations(&key, 1, &key, 1);

    fprintf(stdout, "%ld tables of up to %d keys\n", cases, LONGEST_CHAIN);
}
