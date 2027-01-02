const TREE = 'client/src/visualiser-src/binary-search-tree-visualiser/c/bst.c';
const AVL = 'client/src/visualiser-src/avl-tree-visualiser/c/avl.c';
const LIST = 'client/src/visualiser-src/linked-list-visualiser/c/linked_list.c';
const SORTING = 'client/src/visualiser-src/sorting-visualiser/c/sorting.c';
const heap = (name) => `client/src/visualiser-src/heap-visualiser/c/${name}.c`;
const table = (name) => `client/src/visualiser-src/hash-table-visualiser/c/${name}.c`;

/**
 * One check of one page's C.
 * @typedef {{
 *   name: string,
 *   tool: 'cbmc' | 'exhaustive',
 *   harness: string,
 *   source: string,
 *   defines: string[],
 *   unwind?: number,
 * }} Check
 */

const HEAP_LIMITS = { INSERT: 15, POP: 15, REBUILD: 7 };

const heapChecks = [
  { source: 'max_heap', order: ['MAX_HEAP'] },
  { source: 'min_heap', order: [] },
].flatMap(({ source, order }) =>
  Object.entries(HEAP_LIMITS).map(([operation, maxKeys]) => ({
    name: `${source} ${operation.toLowerCase()}`,
    tool: 'cbmc',
    harness: 'heap.c',
    source: heap(source),
    defines: [...order, operation, `MAX_KEYS=${maxKeys}`],
    unwind: 16,
  }))
);

const tableChecks = [
  { source: 'linear_probing', strategy: 'LINEAR' },
  { source: 'quadratic_probing', strategy: 'QUADRATIC' },
  { source: 'double_hashing', strategy: 'DOUBLE' },
].flatMap(({ source, strategy }) =>
  ['START', 'INSERT', 'DELETE'].map((operation) => ({
    name: `${source} ${operation.toLowerCase()}`,
    tool: 'cbmc',
    harness: 'hash_table.c',
    source: table(source),
    defines: [strategy, operation],
    unwind: 12,
  }))
);

const exhaustive = (name, harness, source, defines = []) => ({
  name,
  tool: 'exhaustive',
  harness,
  source,
  defines,
});

/** @type {Check[]} */
export const CHECKS = [
  exhaustive('bst', 'tree.c', TREE),
  exhaustive('avl', 'tree.c', AVL, ['AVL']),
  exhaustive('linked_list', 'linked_list.c', LIST),
  exhaustive('separate_chaining', 'separate_chaining.c', table('separate_chaining')),
  exhaustive('sorting', 'sorting.c', SORTING),
  ...heapChecks,
  ...tableChecks,
];

/**
 * Bugs put into a copy of the C to show that its check fails on them. A proof
 * whose assumptions can never hold passes on anything, so each check has one.
 * `find` appears `at` times before the one replaced (0 when left out).
 * @type {{ check: string, bug: string, find: string, replace: string, at?: number }[]}
 */
export const PLANTED_BUGS = [
  { check: 'bst', bug: 'tree_join loses a subtree', find: 'parent->left = curr->right;', replace: 'parent->left = NULL;' },
  { check: 'bst', bug: 'a rotation loses the old root', find: 'new_root->left = node;', replace: 'new_root->left = NULL;' },
  { check: 'avl', bug: 'delete skips the double rotation', find: 'if (get_balance(node->left) < 0)', replace: 'if (0)' },
  { check: 'avl', bug: 'delete leaks its node', find: 'free(node);', replace: '' },
  { check: 'linked_list', bug: 'insert goes one node too far', find: 'curr_pos < index - 1', replace: 'curr_pos < index' },
  {
    check: 'linked_list', bug: 'search prints more than the recorder can hold',
    find: 'return curr != NULL;',
    // Print once. The recorder must reject truncation even if there is no subsequent write.
    replace: 'if (value == -1 && list->head == NULL) { printf("x"); printf("%4095s", ""); } return curr != NULL;',
  },
  { check: 'linked_list', bug: 'delete leaks its node', find: 'free(curr);', replace: '' },
  { check: 'separate_chaining', bug: 'insert adds a key twice', find: 'if (curr->key == key) {\n            return;', replace: 'if (0) {\n            return;' },
  { check: 'separate_chaining', bug: 'insert loses the rest of the chain', find: 'last->next = new;', replace: 'ht->chains[i] = new;' },
  { check: 'separate_chaining', bug: 'search only looks at the first node', find: 'curr = curr->next;\n    }\n    return false;', replace: 'break;\n    }\n    return false;' },
  { check: 'separate_chaining', bug: 'delete of a first node loses the rest', find: 'ht->chains[i] = curr->next;', replace: 'ht->chains[i] = NULL;' },
  { check: 'separate_chaining', bug: 'delete leaves the node in its chain', find: 'prev->next = curr->next;', replace: 'prev->next = curr;' },
  { check: 'separate_chaining', bug: 'delete leaks its node', find: 'free(curr);', replace: '' },
  { check: 'separate_chaining', bug: 'push drops the chain it goes in front of', find: 'node->next = ht->chains[idx];', replace: 'node->next = NULL;' },
  { check: 'sorting', bug: 'bubble sort reads past the end', find: 'j < arr_size - i - 1', replace: 'j < arr_size - i' },
  { check: 'sorting', bug: 'insertion sort stops at the wrong time', find: 'if (val >= a[j-1])', replace: 'if (val < a[j-1])' },
  { check: 'sorting', bug: 'selection sort picks the largest', find: 'arr[j] < arr[min_index]', replace: 'arr[j] > arr[min_index]' },
  { check: 'sorting', bug: 'merge sort drops the last value', find: 'while (right <= high)', replace: 'while (right < high)' },
  { check: 'sorting', bug: 'partition puts the pivot one place early', find: 'j = a[i] < v ? i : i-1;', replace: 'j = i-1;' },
  { check: 'max_heap insert', bug: 'insert sifts the wrong way', find: 'h->a[i] > h->a[p]', replace: 'h->a[i] < h->a[p]' },
  { check: 'max_heap pop', bug: 'pop follows the wrong child', find: 'h->a[right] > h->a[best]', replace: 'h->a[right] < h->a[best]' },
  { check: 'max_heap rebuild', bug: 'rebuild sifts the wrong way', find: 'h->a[i] > h->a[p]', replace: 'h->a[i] < h->a[p]', at: 1 },
  { check: 'min_heap insert', bug: 'insert ignores a full heap', find: 'if (h->size == CAPACITY)', replace: 'if (0)' },
  { check: 'min_heap pop', bug: 'pop looks at the wrong children', find: 'int best = 2 * i + 1;', replace: 'int best = 2 * i;' },
  { check: 'min_heap rebuild', bug: 'rebuild drops the last key', find: 'k < n', replace: 'k < n - 1', at: 1 },
  ...['linear_probing', 'quadratic_probing', 'double_hashing'].flatMap((name) => [
    { check: `${name} start`, bug: 'a new table starts with garbage', find: 'ht->state = calloc(CAPACITY, sizeof(State));', replace: 'ht->state = malloc(CAPACITY * sizeof(State));' },
    { check: `${name} insert`, bug: 'insert skips a deleted bucket', find: 'if (target == -1) target = idx;\n            break;', replace: 'target = idx;\n            break;' },
    { check: `${name} insert`, bug: 'insert stops at the first deleted bucket', find: 'target = idx;\n        }', replace: 'target = idx;\n            break;\n        }' },
    { check: `${name} delete`, bug: 'delete empties the bucket', find: 'ht->state[idx] = DELETED;', replace: 'ht->state[idx] = EMPTY;' },
    { check: `${name} delete`, bug: 'delete sets an unknown state', find: 'ht->state[idx] = DELETED;', replace: 'ht->state[idx] = 3;' },
  ]),
];
