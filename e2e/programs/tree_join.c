#include <stdlib.h>

// Joining two trees (docs/structs-compiler.md, section 13): 10 over 5, and 30
// over 20, side by side, then 30 becomes 10's right child.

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
    struct node *small = node(10, node(5, NULL, NULL), NULL);
    struct node *big = node(30, node(20, NULL, NULL), NULL);
    small->right = big; // one tree: 10 over 5 and 30, 30 over 20
    return 0;
}
