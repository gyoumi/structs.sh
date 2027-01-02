#include <stdlib.h>

// Tree nodes with a link to their parent (docs/structs-compiler.md, section
// 13). `parent` isn't a child, so it isn't drawn: 8 over 4 and 9, with no
// arrows going up.

struct node {
    int value;
    struct node *left;
    struct node *right;
    struct node *parent;
};

struct node *node(int value, struct node *parent) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->left = NULL;
    n->right = NULL;
    n->parent = parent;
    return n;
}

int main(void) {
    struct node *root = node(8, NULL);
    root->left = node(4, root);
    root->right = node(9, root);
    struct node *up = root->right->parent; // the root, 8
    return up != root;
}
