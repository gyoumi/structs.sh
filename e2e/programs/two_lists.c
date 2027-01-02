#include <stdlib.h>

// Two lists side by side, both with a 2 in them (docs/structs-compiler.md,
// section 13). Then the last node of `b` moves to the end of `a`.

struct node {
    int value;
    struct node *next;
};

struct node *node(int value, struct node *next) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->next = next;
    return n;
}

int main(void) {
    struct node *a = node(1, node(2, NULL));
    struct node *b = node(2, node(3, NULL));
    a->next->next = b->next; // a is 1 -> 2 -> 3, and b's 2 points at that 3 too
    b->next = NULL; // b is 2 alone
    return 0;
}
