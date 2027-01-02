#include <stdlib.h>

// A list made from a tree (docs/structs-compiler.md, section 13): the values
// of 2 over 1 and 3, pushed from the largest, give the list 1 -> 2 -> 3 under
// the tree.

struct tnode {
    int key;
    struct tnode *left;
    struct tnode *right;
};

struct lnode {
    int value;
    struct lnode *next;
};

struct tnode *tree(int key, struct tnode *left, struct tnode *right) {
    struct tnode *t = malloc(sizeof(struct tnode));
    t->key = key;
    t->left = left;
    t->right = right;
    return t;
}

struct lnode *push(struct lnode *head, int value) {
    struct lnode *n = malloc(sizeof(struct lnode));
    n->value = value;
    n->next = head;
    return n;
}

int main(void) {
    struct tnode *root = tree(2, tree(1, NULL, NULL), tree(3, NULL, NULL));
    struct lnode *list = push(NULL, root->right->key);
    list = push(list, root->key);
    list = push(list, root->left->key);
    return 0;
}
