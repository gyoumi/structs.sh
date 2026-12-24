#include <stdlib.h>

// Deleting from a binary search tree a node with no children, one child and
// two children (docs/structs-compiler.md, section 13). The tree starts as 50
// over 30 and 70, 30 over 20 on its left, and 70 over 60 on its left.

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

int main(void) {
    struct node *root = node(50, node(30, node(20, NULL, NULL), NULL), node(70, node(60, NULL, NULL), NULL));
    free(root->left->left); // 20 has no children
    root->left->left = NULL;
    struct node *old = root->right; // 70 has one child, 60
    root->right = old->left;
    free(old);
    old = root->right; // 50 has two: 60, the next value after it, takes its place
    root->value = old->value;
    root->right = old->right;
    free(old);
    return 0;
}
