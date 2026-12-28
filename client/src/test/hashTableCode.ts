import type { ProbingStrategy } from '@/visualiser-src/hash-table-visualiser/c/hashTableStep';
import type { HashOp } from './hashTables';

// The code the hash table page shows for each operation, written out here so that a change to
// linear_probing.c that a user would see has to be made here too. The other strategies' C is that text with only the
// changes section 28 of docs/structs-compiler.md lists.

const insertCode = `void insert(HashTable ht, int key) {
    int start = key % ht->size;
    int target = -1;
    for (int i = 0; i < ht->size; i++) {
        int idx = (start + i) % ht->size;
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
        printf("Table is full\\n");
        return;
    }
    ht->keys[target] = key;
    ht->state[target] = OCCUPIED;
}`;

const searchCode = `bool search(HashTable ht, int key) {
    int start = key % ht->size;
    for (int i = 0; i < ht->size; i++) {
        int idx = (start + i) % ht->size;
        if (ht->state[idx] == EMPTY) {
            return false;
        }
        if (ht->state[idx] == OCCUPIED && ht->keys[idx] == key) {
            return true;
        }
    }
    return false;
}`;

const deleteCode = `void delete(HashTable ht, int key) {
    int start = key % ht->size;
    for (int i = 0; i < ht->size; i++) {
        int idx = (start + i) % ht->size;
        if (ht->state[idx] == EMPTY) {
            break;
        }
        if (ht->state[idx] == OCCUPIED && ht->keys[idx] == key) {
            ht->state[idx] = DELETED;
            return;
        }
    }
    printf("Not found\\n");
}`;

export const HASH_TABLE_CODE: Record<HashOp['kind'], string> = {
  insert: insertCode,
  search: searchCode,
  delete: deleteCode,
};

const HASH_LINE = '    int start = key % ht->size;\n';
const LINEAR_PROBE = 'int idx = (start + i) % ht->size;';

/** `text`, linear probing's C, as `strategy` has it. It can be one operation or a whole file. */
export const asStrategy = (text: string, strategy: ProbingStrategy): string => {
  switch (strategy) {
    case 'linear':
      return text;
    case 'quadratic':
      return text.replaceAll(LINEAR_PROBE, 'int idx = (start + i * i) % ht->size;');
    case 'double':
      return text
        .replaceAll(LINEAR_PROBE, 'int idx = (start + i * step) % ht->size;')
        .replaceAll(HASH_LINE, `${HASH_LINE}    int step = 7 - (key % 7);\n`);
    default:
      return strategy satisfies never;
  }
};

/** The code the page shows for `kind` on a table of `strategy`. */
export const hashTableCode = (kind: HashOp['kind'], strategy: ProbingStrategy): string =>
  asStrategy(HASH_TABLE_CODE[kind], strategy);
