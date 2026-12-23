#include <stdlib.h>

// A binary tree beside a linked list (docs/structs-compiler.md, section 11).
// e2e/tests/debugger-trees.spec.ts and the client's parser tests use the lines
// marked below.

struct tnode {
    int key;
    struct tnode *left;
    struct tnode *right;
};

struct lnode {
    int value;
    struct lnode *next;
};

struct tnode *leaf(int key) {
    struct tnode *t = malloc(sizeof(struct tnode));
    t->key = key;
    t->left = NULL;
    t->right = NULL;
    return t;
}

struct lnode *push(struct lnode *head, int value) {
    struct lnode *n = malloc(sizeof(struct lnode));
    n->value = value;
    n->next = head;
    return n;
}

int main(void) {
    struct tnode *root = leaf(20);
    root->left = leaf(10);
    root->right = leaf(30);
    struct lnode *list = NULL; // line 37: the tree is built, no list yet
    list = push(list, 3);
    list = push(list, 2);
    list = push(list, 1);
    int done = 1; // line 41: the tree, and the list 1 -> 2 -> 3
    return done - 1;
}
