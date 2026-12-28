#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>

#define CAPACITY 11

typedef enum { EMPTY, OCCUPIED, DELETED } State;

typedef struct hashTable {
    int *keys;
    State *state;
    int size;
} *HashTable;

//@structs array(struct hashTable, data: keys, size: size, state: state)

//@structs start(create_table)
HashTable create_table(void) {
    HashTable ht = malloc(sizeof(*ht));
    ht->keys = calloc(CAPACITY, sizeof(int));
    ht->state = calloc(CAPACITY, sizeof(State));
    ht->size = CAPACITY;
    return ht;
}

//@structs op(set, "Set", ht: root, idx: int, key: int, state: int)
void set(HashTable ht, int idx, int key, int state) {
    ht->keys[idx] = key;
    ht->state[idx] = state;
}

//@structs op(insert, "Insert", ht: root, key: int)
void insert(HashTable ht, int key) {
    int start = key % ht->size;
    int step = 7 - (key % 7);
    int target = -1;
    for (int i = 0; i < ht->size; i++) {
        int idx = (start + i * step) % ht->size;
        if (ht->state[idx] == OCCUPIED && ht->keys[idx] == key) {
            return;
        }
        if (ht->state[idx] == DELETED && target == -1) {
            target = idx;
        }
        if (ht->state[idx] == EMPTY) {
            if (target == -1) target = idx;
            break;
        }
    }
    if (target == -1) {
        printf("Table is full\n");
        return;
    }
    ht->keys[target] = key;
    ht->state[target] = OCCUPIED;
}

//@structs op(search, "Search", ht: root, key: int)
bool search(HashTable ht, int key) {
    int start = key % ht->size;
    int step = 7 - (key % 7);
    for (int i = 0; i < ht->size; i++) {
        int idx = (start + i * step) % ht->size;
        if (ht->state[idx] == EMPTY) {
            return false;
        }
        if (ht->state[idx] == OCCUPIED && ht->keys[idx] == key) {
            return true;
        }
    }
    return false;
}

//@structs op(delete, "Delete", ht: root, key: int)
void delete(HashTable ht, int key) {
    int start = key % ht->size;
    int step = 7 - (key % 7);
    for (int i = 0; i < ht->size; i++) {
        int idx = (start + i * step) % ht->size;
        if (ht->state[idx] == EMPTY) {
            break;
        }
        if (ht->state[idx] == OCCUPIED && ht->keys[idx] == key) {
            ht->state[idx] = DELETED;
            return;
        }
    }
    printf("Not found\n");
}
