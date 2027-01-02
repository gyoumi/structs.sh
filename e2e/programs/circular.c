#include <stdlib.h>

// A circular list (docs/structs-compiler.md, section 13): 1 -> 2 -> 3, then 3
// points back at 1, a walk goes once round, and the circle is broken again.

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
    struct node *head = node(1, node(2, node(3, NULL)));
    head->next->next->next = head; // 3 -> 1 closes the circle
    struct node *curr = head->next;
    while (curr != head) {
        curr = curr->next;
    }
    head->next->next->next = NULL; // 1 -> 2 -> 3 again
    return 0;
}
