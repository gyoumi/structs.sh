// Inserts up to MAX_NODES keys in every order, then runs every other operation
// on the tree. The keys are 0, 2, 4 and so on, so deleting an odd key looks for
// one between two others. The trees only compare keys, so these cover any ints.
#include "support.h"
#include SOURCE

#define MAX_NODES 7

static long cases;
static const int *order;
static int order_length;

static void fail(const char *operation, int key, const char *problem) {
    fprintf(stderr, "%s %d: %s\n", operation, key, problem);
    print_values(stderr, "  keys inserted, in order:", order, order_length);
    exit(1);
}

/** The height of a valid tree of `expected` keys in order, or -1. */
static int valid_height(struct node *node, const int expected[], int length, int *seen) {
    if (node == NULL) return 0;
    int left = valid_height(node->left, expected, length, seen);
    if (left < 0 || *seen >= length || node->value != expected[*seen]) return -1;
    (*seen)++;
    int right = valid_height(node->right, expected, length, seen);
    if (right < 0) return -1;
    int height = (left > right ? left : right) + 1;
#if defined(AVL)
    if (left - right > 1 || right - left > 1 || node->height != height) return -1;
#endif
    return height;
}

/** Checks the tree holds the first `count` keys, apart from `missing`. */
static void check(struct node *tree, int count, int missing, const char *operation, int key) {
    int expected[MAX_NODES];
    int length = 0;
    for (int i = 0; i < count; i++)
        if (2 * i != missing) expected[length++] = 2 * i;
    int seen = 0;
    if (valid_height(tree, expected, length, &seen) < 0 || seen != length)
        fail(operation, key, "the keys are wrong or out of order, or the tree is unbalanced");
    if (live_blocks != length) fail(operation, key, "a node leaked or was freed early");
    cases++;
}

static struct node *build(void) {
    struct node *tree = NULL;
    for (int i = 0; i < order_length; i++) tree = insert(tree, order[i]);
    return tree;
}

static void free_tree(struct node *node) {
    if (node == NULL) return;
    free_tree(node->left);
    free_tree(node->right);
    free(node);
}

typedef enum { PRE, IN, POST } Traversal;

static void visit(struct node *node, Traversal traversal, int values[], int *count) {
    if (node == NULL) return;
    if (traversal == PRE) values[(*count)++] = node->value;
    visit(node->left, traversal, values, count);
    if (traversal == IN) values[(*count)++] = node->value;
    visit(node->right, traversal, values, count);
    if (traversal == POST) values[(*count)++] = node->value;
}

static void check_traversal(struct node *tree, void (*run)(struct node *), Traversal traversal, const char *name) {
    int values[MAX_NODES];
    int count = 0;
    visit(tree, traversal, values, &count);
    char expected[MAX_NODES * 4] = "";
    size_t length = 0;
    for (int i = 0; i < count; i++)
        length += (size_t)snprintf(expected + length, sizeof(expected) - length, "%d ", values[i]);
    clear_printed();
    run(tree);
    if (strcmp(printed, expected) != 0) {
        fprintf(stderr, "  expected: %s\n  printed:  %s\n", expected, printed);
        fail(name, order_length, "printed the keys in the wrong order");
    }
    check(tree, order_length, -1, name, order_length);
}

#if !defined(AVL)
static struct node *find(struct node *node, int key) {
    while (node != NULL && node->value != key) node = key < node->value ? node->left : node->right;
    return node;
}

/** Rotates at every node that has the child that moves up, as the page does. */
static void check_rotations(int key) {
    struct node *tree = build();
    struct node *node = find(tree, key);
    if (node->right != NULL) {
        struct node *up = node->right;
        tree = rotate_left(tree, key);
        check(tree, order_length, -1, "rotate_left", key);
        if (up->left != node) fail("rotate_left", key, "the right child didn't move above the node");
        tree = rotate_right(tree, up->value);
        check(tree, order_length, -1, "rotate_right back", up->value);
        if (node->right != up) fail("rotate_right", up->value, "it didn't undo rotate_left");
    }
    free_tree(tree);
}
#endif

static void check_order(void) {
    struct node *tree = build();
    check(tree, order_length, -1, "insert", order_length ? order[order_length - 1] : -1);
    check_traversal(tree, preorder_traversal, PRE, "preorder_traversal");
    check_traversal(tree, inorder_traversal, IN, "inorder_traversal");
    check_traversal(tree, postorder_traversal, POST, "postorder_traversal");
    for (int key = 0; key < 2 * order_length; key += 2) {
        tree = insert(tree, key);
        check(tree, order_length, -1, "insert again", key);
    }
    free_tree(tree);
    for (int key = -1; key < 2 * order_length; key++) {
        tree = delete(build(), key);
        check(tree, order_length, key, "delete", key);
        free_tree(tree);
    }
#if !defined(AVL)
    for (int key = 0; key < 2 * order_length; key += 2) check_rotations(key);
#endif
}

static void check_every_order(int keys[], int from) {
    if (from == order_length) {
        check_order();
        return;
    }
    for (int i = from; i < order_length; i++) {
        int key = keys[i];
        keys[i] = keys[from];
        keys[from] = key;
        check_every_order(keys, from + 1);
        keys[from] = keys[i];
        keys[i] = key;
    }
}

int main(void) {
    int keys[MAX_NODES];
    for (int i = 0; i < MAX_NODES; i++) keys[i] = 2 * i;
    order = keys;
    for (order_length = 0; order_length <= MAX_NODES; order_length++) check_every_order(keys, 0);
    fprintf(stdout, "%ld trees of up to %d nodes\n", cases, MAX_NODES);
}
