#include <stdlib.h>

// Inserting and deleting in the middle of a list, after a search
// (docs/structs-compiler.md, section 13). The list goes 1 -> 2 -> 4, then
// 1 -> 2 -> 3 -> 4, then 1 -> 3 -> 4.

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

struct node *find(struct node *list, int value) {
    struct node *curr = list;
    while (curr != NULL && curr->value != value) {
        curr = curr->next;
    }
    return curr;
}

int main(void) {
    struct node *list = node(1, node(2, node(4, NULL)));
    struct node *before = find(list, 2);
    before->next = node(3, before->next); // 3 goes between 2 and 4
    struct node *gone = list->next;
    list->next = gone->next; // 2 is left out of the list
    free(gone);
    return 0;
}
