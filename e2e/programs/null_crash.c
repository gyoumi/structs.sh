#include <stdlib.h>

// A program that crashes part way (docs/structs-compiler.md, section 13): a
// walk down a tree for a value it doesn't hold reaches NULL and reads through
// it, which is undefined behaviour on purpose. The run stops on line 33 with
// the tree and the list still drawn.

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

int main(void) {
    struct tnode *root = tree(10, tree(5, NULL, NULL), NULL);
    struct lnode *list = malloc(sizeof(struct lnode));
    list->value = 1;
    list->next = NULL;
    struct tnode *t = root;
    while (t->key != 7) {
        t = t->left;
    }
    return list->value;
}
