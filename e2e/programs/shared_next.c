#include <stdlib.h>

// Two nodes with the same next (docs/structs-compiler.md, section 13): 1 and
// 2 both point at 9, then 2 points at 1 instead.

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
    struct node *tail = node(9, NULL);
    struct node *one = node(1, tail);
    struct node *two = node(2, tail); // 1 -> 9 <- 2
    two->next = one; // 2 -> 1 -> 9
    return 0;
}
