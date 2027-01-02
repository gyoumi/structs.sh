#include <stdlib.h>

// A list whose next is declared through a typedef, `Node *next`, after a
// pointer to a struct with a longer name, `struct node_box *box`, that points
// at something. e2e/tests/linked-list.spec.ts uses the line marked below.

typedef struct node Node;

struct node_box {
    int size;
};

struct node {
    int value;
    struct node_box *box;
    Node *next;
};

Node *prepend(Node *head, int value, struct node_box *box) {
    Node *n = malloc(sizeof(Node));
    n->value = value;
    n->box = box;
    n->next = head;
    return n;
}

int main(void) {
    struct node_box *box = malloc(sizeof(struct node_box));
    box->size = 9;
    Node *list = prepend(NULL, 3, box);
    list = prepend(list, 2, box);
    list = prepend(list, 1, box);
    int done = 1;
    return done - 1; // line 34: the list is 1 -> 2 -> 3, and every box points at the 9
}
