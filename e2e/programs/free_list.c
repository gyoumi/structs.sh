#include <stdlib.h>

// Freeing a whole list, one node at a time from the front
// (docs/structs-compiler.md, section 13).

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
    struct node *list = node(1, node(2, node(3, NULL)));
    while (list != NULL) {
        struct node *next = list->next;
        free(list);
        list = next;
    }
    return 0;
}
