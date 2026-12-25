#include <stdlib.h>

// Ties broken by more than the node next to the shared one
// (docs/structs-compiler.md, section 17, "When chains are as long as each
// other"). There's no main: each test adds one that calls one of these
// functions, so its nodes are the program's first and their addresses go up
// in the order they're made. Each tie is looked at from inside look() or
// hold(), which have no pointer variables. 5 -> 6 is the end of every list.

struct node {
    int value;
    struct node *next;
};

struct list {
    struct node *head;
};

struct table {
    struct node *buckets[4];
};

struct dnode {
    int value;
    struct dnode *next;
    struct dnode *prev;
};

struct node *node(int value) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->next = NULL;
    return n;
}

struct dnode *dnode(int value) {
    struct dnode *n = malloc(sizeof(struct dnode));
    n->value = value;
    n->next = NULL;
    n->prev = NULL;
    return n;
}

void look(void) {
    int here = 0; // @look
}

void hold(struct list s) {
    int here = 0; // @held
}

// 11 -> 12 -> 13 and 21 -> 22 -> 23 into 5, made in the order 12, 21, 23,
// 11, 13, 22: 12 is the lowest of all, but 21 is below 11 and 23 below 13.
void lowest_in_chain(void) {
    struct node *x = node(5);
    x->next = node(6);
    struct node *a2 = node(12);
    struct node *b1 = node(21);
    struct node *b3 = node(23);
    struct node *a1 = node(11);
    struct node *a3 = node(13);
    struct node *b2 = node(22);
    a1->next = a2;
    a2->next = a3;
    a3->next = x;
    b1->next = b2;
    b2->next = b3;
    b3->next = x;
    look();
}

// 11 -> 12 and 21 -> 22 into 5, 21 and 22 made first; a struct list on the
// heap points at 11, the first of its chain.
void head_at_start(void) {
    struct node *x = node(5);
    x->next = node(6);
    struct node *b1 = node(21);
    struct node *b2 = node(22);
    struct node *a1 = node(11);
    struct node *a2 = node(12);
    a1->next = a2;
    a2->next = x;
    b1->next = b2;
    b2->next = x;
    struct list *l = malloc(sizeof(struct list));
    l->head = a1;
    look();
}

// 11 -> 12 and 21 -> 22 into 5, 11 and 12 made first; a struct list on the
// heap points at 21. Every node but the first of each chain is pointed at
// by a list node's next.
void real_head(void) {
    struct node *x = node(5);
    x->next = node(6);
    struct node *a1 = node(11);
    struct node *a2 = node(12);
    struct node *b1 = node(21);
    struct node *b2 = node(22);
    a1->next = a2;
    a2->next = x;
    b1->next = b2;
    b2->next = x;
    struct list *l = malloc(sizeof(struct list));
    l->head = b1;
    look();
}

// Doubly linked: 1 and 2 both into 5, 2 made first. 5's prev points at 1,
// and 6's at 5.
void prev_only(void) {
    struct dnode *x = dnode(5);
    x->next = dnode(6);
    x->next->prev = x;
    struct dnode *b = dnode(2);
    struct dnode *a = dnode(1);
    a->next = x;
    b->next = x;
    x->prev = a;
    look();
}

// 1 and 2 both into 5, 2 made first; a table on the heap holds 1 in
// buckets[2].
void in_array(void) {
    struct node *x = node(5);
    x->next = node(6);
    struct node *b = node(2);
    struct node *a = node(1);
    a->next = x;
    b->next = x;
    struct table *t = malloc(sizeof(struct table));
    for (int i = 0; i < 4; i++) {
        t->buckets[i] = NULL;
    }
    t->buckets[2] = a;
    look();
}

// 1 and 2 both into 5, 1 made first; a struct list on the stack, not the
// heap, points at 2.
void stack_head(void) {
    struct node *x = node(5);
    x->next = node(6);
    struct node *a = node(1);
    struct node *b = node(2);
    a->next = x;
    b->next = x;
    struct list s;
    s.head = b;
    hold(s);
}
