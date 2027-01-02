// linked_list.c's five operations, line for line, with every pointer to a
// node written `Node *`, a typedef of struct node. The root's first pointer
// field, `head`, is a `Node *`; after it, `spare` is a `struct node *` that
// create_new_list points at a node holding 99 that is never in the list. So
// `head` is NULL in a new session while the other pointer field isn't.
#include <stdlib.h>

typedef struct node Node;

//@structs list(struct node, value: value, next: next)
struct node {
    int value;
    Node *next;
};

struct list {
    Node *head;
    struct node *spare;
};

//@structs start(create_new_list)
struct list *create_new_list(void) {
    struct list *list = malloc(sizeof(struct list));
    list->head = NULL;
    list->spare = malloc(sizeof(struct node));
    list->spare->value = 99;
    list->spare->next = NULL;
    return list;
}

Node *create_new_node(int value) {
    Node *new_node = malloc(sizeof(Node));
    new_node->value = value;
    new_node->next = NULL;
    return new_node;
}

//@structs op(prepend, "Prepend", value: int, list: root)
void prepend(int value, struct list *list) {
    Node *new_head = create_new_node(value);
    new_head->next = list->head;
    list->head = new_head;
}

//@structs op(append, "Append", value: int, list: root)
void append(int value, struct list *list) {
    Node *new_tail = create_new_node(value);
    if (list->head == NULL) {
        list->head = new_tail;
        return;
    }

    Node *curr = list->head;
    while (curr->next != NULL) {
        curr = curr->next;
    }

    curr->next = new_tail;
}

//@structs op(insert, "Insert", value: int, index: int, list: root)
void insert(int value, int index, struct list *list) {
    Node *new_node = create_new_node(value);
    if (index == 0) {
        new_node->next = list->head;
    }

    if (index == 0 || list->head == NULL) {
        list->head = new_node;
        return;
    } 

    int curr_pos = 0;
    Node *curr = list->head;
    while (curr_pos < index - 1 && curr->next != NULL) {
        curr_pos++;
        curr = curr->next;
    }

    new_node->next = curr->next;
    curr->next = new_node;
}

//@structs op(search, "Search", value: int, list: root)
int search(int value, struct list *list) {
    Node *curr = list->head;
    while (curr != NULL && curr->value != value) {
        curr = curr->next;
    }
    return curr != NULL;
}

// Needs index to be in the list. Past its end, this reads through NULL.

//@structs op(delete, "Delete", index: int, list: root)
void delete(int index, struct list *list) {
    Node *prev = NULL;
    Node *curr = list->head;
    int curr_index = 0;
    while (curr_index < index) {
        prev = curr;
        curr = curr->next;
        curr_index++;
    }

    if (prev == NULL) {
        list->head = list->head->next;
    } else {
        prev->next = curr->next;
    }
    free(curr);
}
