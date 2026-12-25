#include <stdlib.h>

// Inserting and deleting at each place of 1 -> 2 -> 3, one pointer at a time
// (docs/structs-compiler.md, section 17). front_to_back runs first, so its
// nodes are at fresh addresses that go up as they're made: 1, 2, 3, then 9.
// back_to_front makes 3, then 2, then 1. with_list keeps the head in a
// struct list, and its functions have no variable on the head.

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

void free_list(struct node *head) {
    while (head != NULL) {
        struct node *next = head->next;
        free(head);
        head = next;
    }
}

void front_to_back(void) {
    struct node *head = node(1, NULL);
    head->next = node(2, NULL);
    head->next->next = node(3, NULL);
    struct node *n = node(9, NULL);
    struct node *gone = NULL;
    n->next = head; // @first-new
    head = n; // @first-linked
    gone = head;
    head = head->next;
    free(gone); // @first-unlinked
    n = node(9, NULL); // @first-freed
    n->next = head->next;
    head->next = n; // @second-tie
    gone = head->next; // @second-linked
    head->next = gone->next;
    free(gone); // @second-unlinked
    n = node(9, NULL);
    n->next = head->next->next;
    head->next->next = n; // @middle-tie
    gone = head->next->next; // @middle-linked
    head->next->next = gone->next;
    free(gone); // @middle-unlinked
    n = node(9, NULL); // @middle-freed
    head->next->next->next = n; // @last-new
    head->next->next->next = NULL; // @last-linked
    free(n); // @last-unlinked
    free_list(head);
}

void back_to_front(void) {
    struct node *head = node(3, NULL);
    head = node(2, head);
    head = node(1, head);
    struct node *n = node(9, NULL);
    struct node *gone = NULL;
    n->next = head->next;
    head->next = n; // @back-second-tie
    gone = head->next; // @back-second-linked
    head->next = gone->next;
    free(gone); // @back-second-unlinked
    free_list(head);
}

void insert_second(struct list *l, int value) {
    struct node *n = node(value, NULL);
    n->next = l->head->next;
    l->head->next = n; // @list-second-tie
}

void delete_second(struct list *l) {
    struct node *gone = l->head->next;
    l->head->next = gone->next;
    free(gone); // @list-second-unlinked
}

void with_list(void) {
    struct list *l = malloc(sizeof(struct list));
    l->head = node(1, node(2, node(3, NULL)));
    insert_second(l, 9);
    delete_second(l);
    free_list(l->head);
    free(l);
}

int main(void) {
    front_to_back();
    back_to_front();
    with_list();
    return 0;
}
