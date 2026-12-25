#include <stdlib.h>

// Ties between chains of the same length (docs/structs-compiler.md, section
// 17), one rule at a time. Nodes are made in this order, at addresses that go
// up: 9 (low), then 1 -> 2 -> 3, then 8 (high). look() has no pointer
// variables, so only addresses can break a tie there. 1 -> 2 -> 3 is made
// back to front, so 3 is made first, but all three are between 9 and 8.

struct node {
    int value;
    struct node *next;
};

struct list {
    struct node *head;
};

struct node *node(int value, struct node *next) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->next = next;
    return n;
}

void look(void) {
    int here = 0; // @look
}

void relink(struct node *from, struct node *to) {
    from->next = to;
    int done = 1; // @relinked
}

void insert_second(struct list *l, struct node *n) {
    n->next = l->head->next;
    l->head->next = n; // @list-tie
}

int main(void) {
    struct node *low = node(9, NULL);
    struct node *head = node(1, node(2, node(3, NULL)));
    struct node *high = node(8, NULL);
    low->next = head->next;
    look();
    low->next = NULL;
    high->next = head->next;
    look();
    high->next = NULL;
    relink(high, head->next);
    high->next = NULL;
    relink(low, head->next->next);
    low->next = NULL;
    struct list *l = malloc(sizeof(struct list));
    l->head = head;
    insert_second(l, low);
    return 0;
}
