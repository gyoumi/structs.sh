#include <stdlib.h>

// The list 1 -> 2 -> 3 while its second node is inserted and deleted, by
// every kind of code (docs/structs-compiler.md, section 17, "When chains are
// as long as each other, nobody moves"). three() makes 3, then 2, then 1, so
// 2 has a lower address than 1. There's no main: each test adds one that
// calls one of the functions below. Its first marker, @ and its name, is the
// first line after the list is made, and @name-done the last before it's left.

struct node {
    int value;
    struct node *next;
};

struct list {
    struct node *head;
};

struct node *global_head;

struct node *node(int value, struct node *next) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->next = next;
    return n;
}

struct node *three(void) {
    return node(1, node(2, node(3, NULL)));
}

struct node *find(struct node *list, int value) {
    struct node *curr = list;
    while (curr != NULL && curr->value != value) {
        curr = curr->next;
    }
    return curr;
}

void link_after(struct node *before, struct node *n) {
    n->next = before->next;
    before->next = n;
}

void unlink_after(struct node *before) {
    struct node *gone = before->next;
    before->next = gone->next;
    free(gone);
}

void insert_second(struct node **head, int value) {
    struct node *n = node(value, NULL);
    link_after(*head, n);
}

void delete_second(struct node **head) {
    unlink_after(*head);
}

void list_insert_second(struct list *l, int value) {
    insert_second(&l->head, value);
}

void list_delete_second(struct list *l) {
    delete_second(&l->head);
}

void insert_ordered(struct node **head, int value) {
    struct node **at = head;
    while (*at != NULL && (*at)->value < value) {
        at = &(*at)->next;
    }
    *at = node(value, *at);
}

struct node *insert_at(struct node *list, int index, int value) {
    if (index == 0) {
        return node(value, list);
    }
    list->next = insert_at(list->next, index - 1, value);
    return list;
}

// The new and removed nodes' variables are declared before the list's.
void declared_first(void) {
    struct node *n = NULL;
    struct node *gone = NULL;
    struct node *head = three();
    n = node(9, NULL); // @declared_first
    n->next = head->next;
    head->next = n;
    gone = head->next;
    head->next = gone->next;
    free(gone);
    gone = head->next;
    head->next = gone->next;
    free(gone);
    gone = NULL; // @declared_first-done
}

// Deleting in a while, with gone declared inside it.
void in_while(void) {
    struct node *head = node(1, node(9, node(2, node(3, NULL))));
    while (head->next != NULL && head->next->value != 3) { // @in_while
        struct node *gone = head->next;
        head->next = gone->next;
        free(gone);
    }
    head = head; // @in_while-done
}

// Inserting in an if, and in a for body, with n declared inside.
void in_if_and_for(void) {
    struct node *head = three();
    if (head != NULL) { // @in_if_and_for
        struct node *n = node(9, NULL);
        n->next = head->next;
        head->next = n;
    }
    for (int i = 0; i < 2; i++) {
        struct node *n = node(7 + i, NULL);
        n->next = head->next;
        head->next = n;
    }
    head = head; // @in_if_and_for-done
}

// A build loop whose else inserts each value second.
void build_else(void) {
    int values[] = {1, 6, 5, 4};
    struct node *head = NULL; // @build_else
    for (int i = 0; i < 4; i++) {
        if (head == NULL) {
            head = node(values[i], NULL);
        } else {
            struct node *n = node(values[i], NULL);
            n->next = head->next;
            head->next = n;
        }
    }
    head = head; // @build_else-done
}

// A helper given before->next, after a search.
void helper_before_next(void) {
    struct node *list = node(1, node(2, node(4, NULL)));
    struct node *before = find(list, 1); // @helper_before_next
    before->next = node(3, before->next);
    list = list; // @helper_before_next-done
}

// Helpers two deep through struct node **head.
void two_deep(void) {
    struct node *head = three();
    insert_second(&head, 9); // @two_deep
    delete_second(&head);
    delete_second(&head);
    head = head; // @two_deep-done
}

// Helpers three deep, from a struct list on the stack.
void stack_list(void) {
    struct list l;
    l.head = three();
    list_insert_second(&l, 9); // @stack_list
    list_delete_second(&l);
    list_delete_second(&l);
    l.head = l.head; // @stack_list-done
}

// Inserting in order, called from a for on one line.
void ordered_on_one_line(void) {
    int values[] = {2, 1};
    struct node *head = node(0, node(5, NULL));
    for (int i = 0; i < 2; i++) insert_ordered(&head, values[i]); // @ordered_on_one_line
    head = head; // @ordered_on_one_line-done
}

// A global head.
void global(void) {
    global_head = three();
    insert_second(&global_head, 9); // @global
    delete_second(&global_head);
    delete_second(&global_head);
    global_head = global_head; // @global-done
}

// A recursive insert.
void recursive(void) {
    struct node *head = three();
    head = insert_at(head, 1, 9); // @recursive
    delete_second(&head);
    head = head; // @recursive-done
}

// 2 is deleted and 9 made in its freed place, so 9 has a lower address than 1.
void reused(void) {
    struct node *head = three();
    delete_second(&head); // @reused
    insert_second(&head, 9);
    head = head; // @reused-done
}

// a: 1 -> 2 -> 5 -> 6 and b: 3 -> 4 -> 5 -> 6, sharing 5 -> 6.
void build(struct node **a, struct node **b) {
    struct node *tail = node(5, node(6, NULL));
    *a = node(1, node(2, tail));
    *b = node(3, node(4, tail));
    tail = NULL; // @linked
}

int length(struct node *list) {
    int count = 0;
    while (list != NULL) {
        count++;
        list = list->next;
    }
    return count;
}

void shared_tail(void) {
    struct node *a = NULL;
    struct node *b = NULL;
    build(&a, &b);
    int count = length(b);
    count = count; // @shared_tail-done
}
