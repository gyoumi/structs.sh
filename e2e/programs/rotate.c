#include <stdlib.h>

// A right rotation (docs/structs-compiler.md, section 11).
// e2e/tests/debugger-trees.spec.ts uses the lines marked below.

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

struct node *rotate_right(struct node *n) {
    struct node *l = n->left;
    n->left = l->right;
    l->right = n; // line 23: 30's left and 20's right are both 25
    return l; // line 24: 20 over 10 and 30, and 30 over 25
}

int main(void) {
    struct node *root = leaf(30);
    root->left = leaf(20);
    root->left->left = leaf(10);
    root->left->right = leaf(25);
    root = rotate_right(root); // line 32: 30 over 20, and 20 over 10 and 25
    int done = 1; // line 33: root is 20 now
    return done - 1;
}
