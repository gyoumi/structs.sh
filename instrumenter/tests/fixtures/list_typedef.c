#include <stdlib.h>

typedef struct lnode {
    int item;
    struct lnode *link;
} List;

List *push(List *head, int item) {
    List *n = malloc(sizeof(List));
    n->item = item;
    n->link = head;
    return n;
}

int main(void) {
    List *list = push(NULL, 2);
    list = push(list, 1);
    return list->item - 1;
}
