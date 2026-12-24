// List operations written in ways linked_list.c's aren't, for listSteps'
// rules: a line that does several things, a helper that frees, a pointer
// given NULL, a bare `return;` in a loop, comments and strings that say
// return, two pointers with other names that pass each other, links turned
// round without freeing, no step at all, and a crash.
#include <stdio.h>
#include <stdlib.h>

//@structs list(struct node, value: value, next: next)
struct node {
    int value;
    struct node *next;
};

struct list {
    struct node *head;
};

//@structs start(create_new_list)
struct list *create_new_list(void) {
    struct list *list = malloc(sizeof(struct list));
    list->head = NULL;
    return list;
}

struct node *new_node(int value) {
    struct node *node = malloc(sizeof(struct node));
    node->value = value;
    node->next = NULL;
    return node;
}

void release(struct node *node) {
    free(node);
}

//@structs op(append, "Append", value: int, list: root)
void append(int value, struct list *list) {
    struct node *node = new_node(value);
    if (list->head == NULL) {
        list->head = node;
        return;
    }
    struct node *curr = list->head;
    while (curr->next != NULL) {
        curr = curr->next;
    }
    curr->next = node;
}

//@structs op(push_line, "Push on one line", value: int, list: root)
void push_line(int value, struct list *list) {
    struct node *n = new_node(value); n->next = list->head; list->head = n;
}

//@structs op(pop_front, "Pop front", list: root)
void pop_front(struct list *list) {
    struct node *first = list->head;
    list->head = first->next;
    release(first);
}

//@structs op(walk_to_end, "Walk to the end", list: root)
void walk_to_end(struct list *list) {
    struct node *curr = list->head;
    while (curr != NULL) {
        curr = curr->next;
    }
}

//@structs op(find_first, "Find first", value: int, list: root)
void find_first(int value, struct list *list) {
    struct node *curr = list->head;
    while (curr != NULL) {
        if (curr->value == value) {
            return;
        }
        curr = curr->next;
    }
}

//@structs op(walk_and_note, "Walk and note", list: root)
void walk_and_note(struct list *list) {
    struct node *curr = list->head;
    int seen = 1; // return seen
}

//@structs op(walk_and_say, "Walk and say", list: root)
void walk_and_say(struct list *list) {
    struct node *curr = list->head;
    printf("return\n");
}

//@structs op(slow_and_fast, "Slow and fast", list: root)
void slow_and_fast(struct list *list) {
    struct node *slow = list->head;
    struct node *fast = list->head;
    fast = fast->next;
    slow = slow->next;
}

//@structs op(swap_front, "Swap the first two", list: root)
void swap_front(struct list *list) {
    list->head->next->next = list->head;
    list->head = list->head->next;
    list->head->next->next = NULL;
}

//@structs op(nothing, "Nothing", list: root)
void nothing(struct list *list) {
    int n = 0;
    n++;
}

//@structs op(crash_after_push, "Crash after a push", value: int, list: root)
void crash_after_push(int value, struct list *list) {
    struct node *n = new_node(value);
    n->next = list->head;
    list->head = n;
    struct node *gone = NULL;
    gone->value = value;
}
