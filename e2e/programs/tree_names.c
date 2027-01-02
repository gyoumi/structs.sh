#include <stdlib.h>

// Long names, and several names on one node of a tree
// (docs/structs-compiler.md, section 11). e2e/tests/debugger-trees.spec.ts
// uses the line marked below.

struct node {
    int value;
    struct node *left;
    struct node *right;
};

struct node *leaf(int value) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->left = NULL;
    n->right = NULL;
    return n;
}

int main(void) {
    struct node *root = leaf(50);
    root->left = leaf(30);
    root->right = leaf(70);
    struct node *current_node = root->left;
    struct node *parent_of_new = root->left;
    struct node *p = root->left;
    struct node *rightmost_pointer = root->right;
    int done = 1; // line 29: 30 has three names, 70 one long one
    return done - 1;
}
