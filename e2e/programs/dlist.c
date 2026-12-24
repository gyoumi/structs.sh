#include <stdlib.h>

// A doubly linked list: two links to itself, but not named for a tree's
// children, so it's drawn as a list (docs/structs-compiler.md, section 11).
// e2e/tests/debugger-trees.spec.ts uses the line marked below.

struct dnode {
    int value;
    struct dnode *next;
    struct dnode *prev;
};

struct dnode *push(struct dnode *head, int value) {
    struct dnode *n = malloc(sizeof(struct dnode));
    n->value = value;
    n->next = head;
    n->prev = NULL;
    if (head != NULL) {
        head->prev = n;
    }
    return n;
}

int main(void) {
    struct dnode *list = NULL;
    list = push(list, 3);
    list = push(list, 2);
    list = push(list, 1);
    int done = 1; // line 29: 1 <-> 2 <-> 3
    return done - 1;
}
