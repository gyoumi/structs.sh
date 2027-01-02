// A root with two lists of the same struct: `head`, the list drawn, and
// `other`, a second list. Operations that read, compare, point a variable
// at, create, relink and free the other list's nodes, alone and on a line
// that also changes the drawn list. Then (re-check of 5c): the other list's
// node linked into the drawn one, as all of it, at its front and at its end.
#include <stdlib.h>

//@structs list(struct node, value: value, next: next)
struct node {
    int value;
    struct node *next;
};

struct list {
    struct node *head;
    struct node *other;
};

//@structs start(create_new_list)
struct list *create_new_list(void) {
    struct list *list = malloc(sizeof(struct list));
    list->head = NULL;
    list->other = NULL;
    return list;
}

struct node *new_node(int value) {
    struct node *node = malloc(sizeof(struct node));
    node->value = value;
    node->next = NULL;
    return node;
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

//@structs op(push_other, "Push onto the other list", value: int, list: root)
void push_other(int value, struct list *list) {
    struct node *n = new_node(value);
    n->next = list->other;
    list->other = n;
}

//@structs op(walk_other, "Search the other list", value: int, list: root)
int walk_other(int value, struct list *list) {
    struct node *curr = list->other;
    while (curr != NULL && curr->value != value) {
        curr = curr->next;
    }
    return curr != NULL;
}

//@structs op(pop_other, "Pop the other list", list: root)
void pop_other(struct list *list) {
    struct node *first = list->other;
    list->other = first->next;
    free(first);
}

//@structs op(walk_both, "Walk the list, looking at the other", value: int, list: root)
void walk_both(int value, struct list *list) {
    struct node *curr = list->head;
    struct node *o = list->other;
    if (o != NULL && o->value == value) o = o->next;
    curr = curr->next;
}

//@structs op(pop_other_push_head, "Pop the other list and push the list, on one line", value: int, list: root)
void pop_other_push_head(int value, struct list *list) {
    struct node *n = new_node(value);
    struct node *gone = list->other; list->other = gone->next; free(gone); n->next = list->head; list->head = n;
}

//@structs op(take_other, "Take the other list's node as the list", list: root)
void take_other(struct list *list) {
    list->head = list->other;
    list->other = NULL;
}

//@structs op(other_to_front, "Move the other list's node to the front", list: root)
void other_to_front(struct list *list) {
    struct node *n = list->other;
    list->other = NULL;
    n->next = list->head;
    list->head = n;
}

//@structs op(other_to_end, "Move the other list's node to the end", list: root)
void other_to_end(struct list *list) {
    struct node *n = list->other;
    list->other = NULL;
    struct node *curr = list->head;
    while (curr->next != NULL) {
        curr = curr->next;
    }
    curr->next = n;
}
