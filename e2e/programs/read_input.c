#include <stdio.h>
#include <stdlib.h>

// A list of the numbers read from input (docs/structs-compiler.md, section
// 13). The tests type 4, 2 and 6 when the editor first highlights line 23,
// then end the input, so the list ends 6 -> 2 -> 4.

struct node {
    int value;
    struct node *next;
};

struct node *push(struct node *head, int value) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->next = head;
    return n;
}

int main(void) {
    struct node *list = NULL;
    int value;
    while (scanf("%d", &value) == 1) {
        list = push(list, value);
    }
    printf("read %d\n", list == NULL ? 0 : list->value);
    return 0;
}
