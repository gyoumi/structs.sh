#include <stdlib.h>

// Freeing a whole tree, children before their parent
// (docs/structs-compiler.md, section 13): 2 over 1 and 3 is freed 1, 3, 2.

struct node {
    int value;
    struct node *left;
    struct node *right;
};

struct node *node(int value, struct node *left, struct node *right) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->left = left;
    n->right = right;
    return n;
}

void free_tree(struct node *t) {
    if (t != NULL) {
        free_tree(t->left);
        free_tree(t->right);
        free(t);
    }
}

int main(void) {
    struct node *root = node(2, node(1, NULL, NULL), node(3, NULL, NULL));
    free_tree(root);
    return 0;
}
