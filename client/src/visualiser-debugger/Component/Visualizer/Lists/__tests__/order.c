#include <stdlib.h>

// Lists, rows below and circles staying where they were at the step before
// (docs/structs-compiler.md, section 17, "Rows"). There's no main: each test
// adds one that calls one of these functions, so its nodes are the
// program's first. back() makes 3, then 2, then 1, so addresses go down
// along the list; front() makes them in order, so they go up.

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

struct node *back(void) {
    return node(1, node(2, node(3, NULL)));
}

struct node *front(int count) {
    struct node *head = node(1, NULL);
    struct node *tail = head;
    for (int value = 2; value <= count; value++) {
        tail->next = node(value, NULL);
        tail = tail->next;
    }
    return head;
}

// 7, then 8, inserted second and taken out again without being freed, so
// 1, 7 and 8 all point at 2.
void three_tied(void) {
    struct node *head = back();
    struct node *n = node(7, head->next);
    head->next = n;
    head->next = n->next;
    n = node(8, head->next);
    head->next = n;
    head->next = n->next;
    n = NULL; // @three
    n = NULL; // @still
}

// 1 -> 8 -> 9 -> 2 -> 3, then 8 and 9 taken out, one at a time, and not freed.
void two_left_out(void) {
    struct node *head = node(1, node(8, node(9, node(2, node(3, NULL)))));
    head->next = head->next->next; // @all
    head->next = head->next->next; // @nine
    head = head; // @both
}

// 1 taken off the front of 1 -> 2 -> 3 and freed; 9 is made in its place,
// with the lowest address, and put at the end.
void dequeue(void) {
    struct node *head = front(3);
    struct node *old = head;
    head = head->next;
    free(old);
    struct node *n = node(9, NULL);
    head->next->next = n; // @made
    n = NULL; // @appended
}

// The last node, 3, with the lowest address, cut off.
void cut_last(void) {
    struct node *head = back();
    head->next->next = NULL;
    head = head; // @cut
}

// 1 -> 2 -> 3 -> 4 reversed.
void reverse(void) {
    struct node *curr = front(4);
    struct node *prev = NULL;
    while (curr != NULL) { // @reverse
        struct node *next = curr->next;
        curr->next = prev;
        prev = curr;
        curr = next;
    }
    curr = prev; // @reversed
}

// The circle 1 -> 2 -> 3 -> 1, made back to front; 9 inserted second, then
// deleted.
void circle_insert(void) {
    struct node *head = back();
    head->next->next->next = head;
    struct node *n = node(9, head->next); // @closed
    head->next = n;
    head->next = n->next;
    free(n);
    n = NULL; // @circle-done
}

// The circle 1 -> 2 -> 3 -> 1, made back to front, losing its first node.
void circle_delete_first(void) {
    struct node *head = back();
    struct node *last = head->next->next;
    last->next = head;
    last->next = head->next;
    struct node *old = head; // @skipped
    head = head->next;
    free(old);
    old = NULL; // @first-gone
}

// 1 -> 2 -> 3, 21 -> 22 and 11 -> 12, then 1 moved to the front of 11 -> 12.
void one_moves(void) {
    struct node *a = node(1, node(2, node(3, NULL)));
    struct node *b = node(21, node(22, NULL));
    struct node *c = node(11, node(12, NULL));
    a->next = c; // @three-lists
    a = a->next; // @one-moved
}

// 1 -> 2, 21 -> 22 and 11 -> 12, then 2 -> 11 joins the first and last: as
// many nodes on the top row as on the bottom one.
void as_many(void) {
    struct node *a = node(1, node(2, NULL));
    struct node *b = node(21, node(22, NULL));
    struct node *c = node(11, node(12, NULL));
    a->next->next = c; // @apart
    a = a->next; // @joined-up
}

// 1 -> 3 -> 5 and 2 -> 4 -> 6 merged, one pointer at a time.
void merge(void) {
    struct node *n5 = node(5, NULL);
    struct node *n3 = node(3, n5);
    struct node *n1 = node(1, n3);
    struct node *n6 = node(6, NULL);
    struct node *n4 = node(4, n6);
    struct node *n2 = node(2, n4);
    n1->next = n2; // @merge-0
    n2->next = n3; // @merge-1
    n3->next = n4; // @merge-2
    n4->next = n5; // @merge-3
    n5->next = n6; // @merge-4
    n1 = NULL; // @merge-5
}

// A circle of one, 1 -> 1, grown to 1 -> 2 -> 1 by appending 2, which is
// made in a freed place with a lower address than 1.
void grown(void) {
    struct node *spare = node(0, NULL);
    struct node *one = node(1, NULL);
    one->next = one;
    free(spare);
    struct node *two = node(2, NULL);
    one->next = two;
    two->next = one;
    two = NULL; // @grown
}
