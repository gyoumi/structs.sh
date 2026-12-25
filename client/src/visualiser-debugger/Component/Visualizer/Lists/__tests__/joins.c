#include <stdlib.h>

// Rows that join other rows (docs/structs-compiler.md, section 17). chain()
// makes `count` nodes valued first, first + 1, ..., the last pointing at
// `to`, starting from the last. There's no main: each test adds one that
// calls one of these functions, so its nodes are the program's first.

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

struct node *chain(int first, int count, struct node *to) {
    struct node *head = to;
    for (int value = first + count - 1; value >= first; value--) {
        head = node(value, head);
    }
    return head;
}

void look(void) {
    int here = 0; // @look
}

// 10 -> 11 -> 12 -> 13 -> 14 -> 15 -> 1 -> 2, and rows of 2, 4, 1, 3 and 5
// nodes into 1.
void one_node(void) {
    struct node *end = node(2, NULL);
    struct node *t = node(1, end);
    struct node *top = chain(10, 6, t);
    struct node *row = chain(20, 2, t);
    row = chain(30, 4, t); // @one-row
    row = chain(40, 1, t); // @two-rows
    row = chain(50, 3, t); // @three-rows
    row = chain(60, 5, t); // @four-rows
    row = NULL; // @five-rows
}

// 10 -> 11 -> 12 -> 13 -> 14 -> 15, then 20 into 12, 30 -> 31 -> 32 into 14,
// 40 into 32, and 50 into 11. Each row is shorter than the chain already
// leading into the node it joins, so no two chains tie.
void different_nodes(void) {
    struct node *top = chain(10, 6, NULL);
    struct node *row = chain(20, 1, top->next->next);
    row = chain(30, 3, top->next->next->next->next);
    row = chain(40, 1, row->next->next); // @rows-apart
    row = chain(50, 1, top->next); // @row-joins-row
    row = NULL; // @further-left
}

// 10 -> 11 -> 12 -> 1 -> 2, with 20 -> 21 and 30 -> 31 both into 1. pick and
// other are declared first.
void equal_lengths(void) {
    struct node *pick = NULL;
    struct node *other = NULL;
    struct node *end = node(2, NULL);
    struct node *t = node(1, end);
    struct node *top = chain(10, 3, t);
    struct node *first = chain(20, 2, t);
    struct node *second = chain(30, 2, t);
    look();
    pick = second;
    pick = NULL; // @picked
    pick = t;
    other = second;
    pick = NULL; // @skipped
}
