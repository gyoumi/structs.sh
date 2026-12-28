#include <stdbool.h>
#include <stdlib.h>

#define CAPACITY 11

//@structs list(struct node, value: key, next: next)
struct node {
    int key;
    struct node *next;
};

typedef struct hashTable {
    struct node *chains[CAPACITY];
    int size;
} *HashTable;

//@structs start(create_table)
HashTable create_table(void) {
    HashTable ht = calloc(1, sizeof(*ht));
    ht->size = CAPACITY;
    return ht;
}

struct node *newNode(int key) {
    struct node *node = malloc(sizeof(*node));
    node->key = key;
    node->next = NULL;
    return node;
}

//@structs op(push, "Push", ht: root, idx: int, key: int)
void push(HashTable ht, int idx, int key) {
    struct node *node = newNode(key);
    node->next = ht->chains[idx];
    ht->chains[idx] = node;
}

//@structs op(insert, "Insert", ht: root, key: int)
void insert(HashTable ht, int key) {
    int i = key % ht->size;
    struct node *curr = ht->chains[i];
    struct node *last = NULL;
    while (curr != NULL) {
        if (curr->key == key) {
            return;
        }
        last = curr;
        curr = curr->next;
    }
    struct node *new = newNode(key);
    if (last == NULL) {
        ht->chains[i] = new;
    } else {
        last->next = new;
    }
}

//@structs op(search, "Search", ht: root, key: int)
bool search(HashTable ht, int key) {
    int i = key % ht->size;
    struct node *curr = ht->chains[i];
    while (curr != NULL) {
        if (curr->key == key) {
            return true;
        }
        curr = curr->next;
    }
    return false;
}

//@structs op(delete, "Delete", ht: root, key: int)
void delete(HashTable ht, int key) {
    int i = key % ht->size;
    struct node *prev = NULL;
    struct node *curr = ht->chains[i];
    while (curr != NULL && curr->key != key) {
        prev = curr;
        curr = curr->next;
    }
    if (curr == NULL) {
        return;
    }
    if (prev == NULL) {
        ht->chains[i] = curr->next;
    } else {
        prev->next = curr->next;
    }
    free(curr);
}
