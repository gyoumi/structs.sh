#include <stdio.h>
#include <stdlib.h>

//@structs list(struct node, value: value, next: next)
//@structs start(new_list)
//@structs op(push_front, "Push front", list: root, value: int)
//@structs op(insert_at, "Insert at", index: int, list: root, value: int)
//@structs op(push_back, "Push back", value: int, list: root)
//@structs op(contains, "Contains", value: int, list: root)
//@structs op(first, "First", list: root)
//@structs op(mess, "Mess", how: int, list: root)

struct node {
    int value;
    struct node *next;
};

struct list {
    struct node *head;
};

struct list *new_list(void) {
    struct list *list = malloc(sizeof(struct list));
    list->head = NULL;
    return list;
}

struct node *new_node(int value) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->next = NULL;
    printf("+%d", value);
    return n;
}

void push_front(struct list *list, int value) {
    struct node *n = new_node(value);
    n->next = list->head;
    list->head = n;
}

void insert_at(int index, struct list *list, int value) {
    if (index == 0 || list->head == NULL) {
        push_front(list, value);
        return;
    }
    struct node *curr = list->head;
    while (index > 1 && curr->next != NULL) {
        curr = curr->next;
        index--;
    }
    struct node *n = new_node(value);
    n->next = curr->next;
    curr->next = n;
}

void push_back(int value, struct list *list) {
    struct node *n = new_node(value);
    if (list->head == NULL) {
        list->head = n;
        return;
    }
    struct node *curr = list->head;
    while (curr->next != NULL) {
        curr = curr->next;
    }
    curr->next = n;
}

int contains(int value, struct list *list) {
    struct node *curr = list->head;
    while (curr != NULL && curr->value != value) {
        curr = curr->next;
    }
    return curr != NULL;
}

struct node *first(struct list *list) {
    return list->head;
}

void mess(int how, struct list *list) {
    struct node *old = list->head;
    list->head = new_node(99);
    free(old);
    if (how == 0) {
        struct node *nothing = NULL;
        nothing->value = 1;
    }
    while (how == 1) {
        list->head->value++;
    }
}
