#include <stdlib.h>

// Rows and places for drawLists (docs/structs-compiler.md, section 17).
// Two lists, made so that the one whose first node was made last still has
// the lowest address: 1 -> 2 -> 3 is made back to front, starting with 3,
// the first node allocated, and 4 -> 5 in between. Then a tree node, and
// three names on 1.

struct node {
    int value;
    struct node *next;
};

struct tnode {
    int key;
    struct tnode *left;
    struct tnode *right;
};

struct node *node(int value, struct node *next) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->next = next;
    return n;
}

int main(void) {
    struct node *a = NULL; // @empty
    a = node(3, NULL);
    struct node *b = node(5, NULL); // @one
    b = node(4, b);
    a = node(2, a);
    a = node(1, a);
    struct node *c = NULL; // @two
    struct tnode *t = malloc(sizeof(struct tnode));
    t->key = 7;
    t->left = NULL;
    t->right = NULL;
    c = a; // @tree
    struct node *d = a;
    b = NULL; // @three
    return 0;
}
