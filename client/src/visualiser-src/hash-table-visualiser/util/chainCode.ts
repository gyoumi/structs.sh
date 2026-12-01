import type { ChainStep, HashOp } from '@/Services/challenges/challenges';

type OpKind = HashOp['kind'];

export const chainInsertCodeSnippet = `void insert(HashTable ht, int key) {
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
}`;

export const chainSearchCodeSnippet = `bool search(HashTable ht, int key) {
    int i = key % ht->size;
    struct node *curr = ht->chains[i];
    while (curr != NULL) {
        if (curr->key == key) {
            return true;
        }
        curr = curr->next;
    }
    return false;
}`;

export const chainDeleteCodeSnippet = `void delete(HashTable ht, int key) {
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
}`;

/** The C function shown in the code panel for each chaining operation. */
export const chainSnippetFor = (kind: OpKind): string => {
  switch (kind) {
    case 'insert':
      return chainInsertCodeSnippet;
    case 'search':
      return chainSearchCodeSnippet;
    case 'delete':
      return chainDeleteCodeSnippet;
    default:
      return kind satisfies never;
  }
};

/** The line `free(curr)` is on, where an unlink's second step stops. */
export const CHAIN_FREE_LINE = 17;

const byOp = (kind: OpKind, insert: number, search: number, del: number): number => {
  switch (kind) {
    case 'insert':
      return insert;
    case 'search':
      return search;
    case 'delete':
      return del;
    default:
      return kind satisfies never;
  }
};

/** The 1-indexed line of `chainSnippetFor(kind)` that `step` runs; for `unlink`, its first step's line. */
export const chainLineForStep = (kind: OpKind, step: ChainStep): number => {
  switch (step.kind) {
    case 'computeHash':
      return 2;
    case 'visit':
      return byOp(kind, 6, 5, 5);
    case 'alreadyPresent':
      return 7;
    case 'found':
      return 6;
    case 'notFound':
      return 10;
    case 'append':
      return step.position === 0 ? 14 : 16;
    case 'unlink':
      return step.position === 0 ? 13 : 15;
    default:
      return step satisfies never;
  }
};
