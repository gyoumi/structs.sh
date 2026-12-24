// List operations written in ways linked_list.c's aren't, for listSteps'
// rules: a line that does several things, a helper that frees, a pointer
// given NULL, a bare `return;` in a loop, comments and strings that say
// return, two pointers with other names that pass each other, links turned
// round without freeing, no step at all, and a crash. Then (review of 5c): a
// search by a `for` loop that declares curr, with the list last and first;
// nodes made inline by calloc and by malloc; an arrow and head curved over and
// aimed back at the next place; head set to NULL then to a new node below the
// row; and block comments over several lines, and `/*` in a string or after
// `//`. Then (re-check of 5c): head set to NULL and back, to where it last
// pointed or not; the first node freed and one appended in one operation; a
// `//` comment a backslash continues onto a line with `/*`; and the same node
// compared on two lines.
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

//@structs op(find_for, "Find by a for loop", value: int, list: root)
int find_for(int value, struct list *list) {
    for (struct node *curr = list->head; curr != NULL; curr = curr->next) {
        if (curr->value == value) return 1;
    }
    return 0;
}

//@structs op(find_for_root_first, "Find by a for loop, list first", list: root, value: int)
int find_for_root_first(struct list *list, int value) {
    for (struct node *curr = list->head; curr != NULL; curr = curr->next) {
        if (curr->value == value) return 1;
    }
    return 0;
}

//@structs op(push_calloc, "Push, made by calloc", value: int, list: root)
void push_calloc(int value, struct list *list) {
    struct node *n = calloc(1, sizeof *n);
    n->value = value;
    n->next = list->head;
    list->head = n;
}

//@structs op(push_malloc, "Push, made by malloc", value: int, list: root)
void push_malloc(int value, struct list *list) {
    struct node *n = malloc(sizeof *n);
    n->value = value;
    n->next = list->head;
    list->head = n;
}

//@structs op(skip_and_back, "Skip the second node, then link it again", list: root)
void skip_and_back(struct list *list) {
    struct node *curr = list->head;
    curr = curr->next;
    list->head->next = curr->next;
    list->head->next = curr;
}

//@structs op(head_skip_and_back, "Point head past the first node, then back", list: root)
void head_skip_and_back(struct list *list) {
    struct node *curr = list->head;
    list->head = curr->next;
    list->head = curr;
}

//@structs op(detach_and_push, "Head to NULL, then to a new node", value: int, list: root)
void detach_and_push(int value, struct list *list) {
    struct node *n = new_node(value);
    n->next = list->head;
    list->head = NULL;
    list->head = n;
}

//@structs op(walk_past_comment, "Walk past a block comment", value: int, list: root)
void walk_past_comment(int value, struct list *list) {
    struct node *curr = list->head;
    /* this could compare
       curr->value */ curr = curr->next;
}

//@structs op(walk_note_return, "Walk, with return in a block comment", list: root)
void walk_note_return(struct list *list) {
    struct node *curr = list->head;
    int seen = 1; /* no
       return here */ seen++;
}

//@structs op(slash_star_in_string, "Compare after a string with /*", value: int, list: root)
void slash_star_in_string(int value, struct list *list) {
    struct node *curr = list->head;
    printf("/*\n");
    if (curr->value == value) printf("found\n");
}

//@structs op(slash_star_after_line_comment, "Compare after // with /*", value: int, list: root)
void slash_star_after_line_comment(int value, struct list *list) {
    struct node *curr = list->head;
    int seen = 0; // a /* here starts nothing
    if (curr->value == value) seen++;
}

//@structs op(head_null_and_back, "Head past the first node, to NULL, then back to it", list: root)
void head_null_and_back(struct list *list) {
    struct node *curr = list->head;
    list->head = curr->next;
    list->head = NULL;
    list->head = curr;
}

//@structs op(head_null_and_next, "Head past the first node, to NULL, past it again, then back", list: root)
void head_null_and_next(struct list *list) {
    struct node *curr = list->head;
    list->head = curr->next;
    list->head = NULL;
    list->head = curr->next;
    list->head = curr;
}

//@structs op(pop_then_append, "Pop the first node, then append", value: int, list: root)
void pop_then_append(int value, struct list *list) {
    struct node *curr = list->head;
    list->head = curr->next;
    free(curr);
    struct node *n = new_node(value);
    if (list->head == NULL) {
        list->head = n;
        return;
    }
    curr = list->head;
    while (curr->next != NULL) {
        curr = curr->next;
    }
    curr->next = n;
}

//@structs op(line_comment_continued, "Compare after a // comment that a backslash continues", value: int, list: root)
int line_comment_continued(int value, struct list *list) {
    struct node *curr = list->head;
    int seen = 0; // this comment goes on \
       curr = curr->next; /* and this is still it
    if (curr->value == value) return 1;
    return seen;
}

//@structs op(compare_twice, "Compare the first node on two lines", value: int, list: root)
int compare_twice(int value, struct list *list) {
    struct node *curr = list->head;
    int same = curr->value == value;
    int other = curr->value != value;
    return same + other;
}
