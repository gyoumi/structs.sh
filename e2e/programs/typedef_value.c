#include <stdlib.h>

// A list whose value's type is hidden in a typedef, `Item value`, and declared
// after `next`. e2e/tests/linked-list.spec.ts uses the line marked below.

typedef int Item;

struct node {
    struct node *next;
    Item value;
};

struct node *prepend(struct node *head, Item value) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->next = head;
    return n;
}

int main(void) {
    struct node *list = prepend(NULL, 3);
    list = prepend(list, 2);
    list = prepend(list, 1);
    int done = 1;
    return done - 1; // line 25: the list is 1 -> 2 -> 3
}
