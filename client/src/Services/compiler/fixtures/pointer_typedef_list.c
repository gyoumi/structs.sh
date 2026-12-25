// linked_list.c's five operations, line for line, with every pointer to a
// node written `NodePtr`, a typedef of `struct node *` itself.
#include <stdlib.h>

typedef struct node *NodePtr;

//@structs list(struct node, value: value, next: next)
struct node {
    int value;
    NodePtr next;
};

struct list {
    NodePtr head;
};

//@structs start(create_new_list)
struct list *create_new_list(void) {
    struct list *list = malloc(sizeof(struct list));
    list->head = NULL;
    return list;
}

NodePtr create_new_node(int value) {
    NodePtr new_node = malloc(sizeof(struct node));
    new_node->value = value;
    new_node->next = NULL;
    return new_node;
}

//@structs op(prepend, "Prepend", value: int, list: root)
void prepend(int value, struct list *list) {
    NodePtr new_head = create_new_node(value);
    new_head->next = list->head;
    list->head = new_head;
}

//@structs op(append, "Append", value: int, list: root)
void append(int value, struct list *list) {
    NodePtr new_tail = create_new_node(value);
    if (list->head == NULL) {
        list->head = new_tail;
        return;
    }

    NodePtr curr = list->head;
    while (curr->next != NULL) {
        curr = curr->next;
    }

    curr->next = new_tail;
}

//@structs op(insert, "Insert", value: int, index: int, list: root)
void insert(int value, int index, struct list *list) {
    NodePtr new_node = create_new_node(value);
    if (index == 0) {
        new_node->next = list->head;
    }

    if (index == 0 || list->head == NULL) {
        list->head = new_node;
        return;
    } 

    int curr_pos = 0;
    NodePtr curr = list->head;
    while (curr_pos < index - 1 && curr->next != NULL) {
        curr_pos++;
        curr = curr->next;
    }

    new_node->next = curr->next;
    curr->next = new_node;
}

//@structs op(search, "Search", value: int, list: root)
int search(int value, struct list *list) {
    NodePtr curr = list->head;
    while (curr != NULL && curr->value != value) {
        curr = curr->next;
    }
    return curr != NULL;
}

// Needs index to be in the list. Past its end, this reads through NULL.

//@structs op(delete, "Delete", index: int, list: root)
void delete(int index, struct list *list) {
    NodePtr prev = NULL;
    NodePtr curr = list->head;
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
