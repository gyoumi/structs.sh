// linked_list.c's five operations, line for line, with the root's `head`
// declared `const struct node *`. Where an operation copies head into a
// `struct node *`, it casts the const away, on the same line.
#include <stdlib.h>

//@structs list(struct node, value: value, next: next)
struct node {
    int value;
    struct node *next;
};

struct list {
    const struct node *head;
};

//@structs start(create_new_list)
struct list *create_new_list(void) {
    struct list *list = malloc(sizeof(struct list));
    list->head = NULL;
    return list;
}

struct node *create_new_node(int value) {
    struct node *new_node = malloc(sizeof(struct node));
    new_node->value = value;
    new_node->next = NULL;
    return new_node;
}

//@structs op(prepend, "Prepend", value: int, list: root)
void prepend(int value, struct list *list) {
    struct node *new_head = create_new_node(value);
    new_head->next = (struct node *)list->head;
    list->head = new_head;
}

//@structs op(append, "Append", value: int, list: root)
void append(int value, struct list *list) {
    struct node *new_tail = create_new_node(value);
    if (list->head == NULL) {
        list->head = new_tail;
        return;
    }

    struct node *curr = (struct node *)list->head;
    while (curr->next != NULL) {
        curr = curr->next;
    }

    curr->next = new_tail;
}

//@structs op(insert, "Insert", value: int, index: int, list: root)
void insert(int value, int index, struct list *list) {
    struct node *new_node = create_new_node(value);
    if (index == 0) {
        new_node->next = (struct node *)list->head;
    }

    if (index == 0 || list->head == NULL) {
        list->head = new_node;
        return;
    } 

    int curr_pos = 0;
    struct node *curr = (struct node *)list->head;
    while (curr_pos < index - 1 && curr->next != NULL) {
        curr_pos++;
        curr = curr->next;
    }

    new_node->next = curr->next;
    curr->next = new_node;
}

//@structs op(search, "Search", value: int, list: root)
int search(int value, struct list *list) {
    struct node *curr = (struct node *)list->head;
    while (curr != NULL && curr->value != value) {
        curr = curr->next;
    }
    return curr != NULL;
}

// Needs index to be in the list. Past its end, this reads through NULL.

//@structs op(delete, "Delete", index: int, list: root)
void delete(int index, struct list *list) {
    struct node *prev = NULL;
    struct node *curr = (struct node *)list->head;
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
