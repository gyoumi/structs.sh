// Runs each list operation at every index of every length up to MAX_LENGTH, and
// compares the list with an array.
#include "support.h"
#include SOURCE

#define MAX_LENGTH 12
#define NEW_VALUE 1000

static long cases;

static void check(struct list *list, const int expected[], int length, const char *operation, int at) {
    struct node *node = list->head;
    int count = 0;
    while (node != NULL && count < length && node->value == expected[count]) {
        node = node->next;
        count++;
    }
    if (node != NULL || count != length || live_blocks != length + 1) {
        fprintf(stderr, "%s %d gave a wrong list: matched %d nodes, %ld nodes allocated\n", operation, at,
                count, live_blocks - 1);
        print_values(stderr, "  expected:", expected, length);
        exit(1);
    }
    cases++;
}

static struct list *list_of(int length, int values[]) {
    struct list *list = create_new_list();
    for (int i = 0; i < length; i++) {
        append(i, list);
        values[i] = i;
        check(list, values, i + 1, "append", i);
    }
    return list;
}

static void free_list(struct list *list) {
    while (list->head != NULL) {
        struct node *next = list->head->next;
        free(list->head);
        list->head = next;
    }
    free(list);
}

static void check_insert(int length, int index) {
    int values[MAX_LENGTH + 1];
    struct list *list = list_of(length, values);
    // Past the end, insert appends.
    int at = index < length ? index : length;
    memmove(&values[at + 1], &values[at], (size_t)(length - at) * sizeof(int));
    values[at] = NEW_VALUE;
    insert(NEW_VALUE, index, list);
    check(list, values, length + 1, "insert at", index);
    free_list(list);
}

static void check_prepend(int length) {
    int values[MAX_LENGTH + 1];
    struct list *list = list_of(length, values);
    memmove(&values[1], &values[0], (size_t)length * sizeof(int));
    values[0] = NEW_VALUE;
    prepend(NEW_VALUE, list);
    check(list, values, length + 1, "prepend to length", length);
    free_list(list);
}

static void check_delete(int length, int index) {
    int values[MAX_LENGTH + 1];
    struct list *list = list_of(length, values);
    memmove(&values[index], &values[index + 1], (size_t)(length - index - 1) * sizeof(int));
    delete(index, list);
    check(list, values, length - 1, "delete at", index);
    free_list(list);
}

static void check_search(int length) {
    int values[MAX_LENGTH + 1];
    struct list *list = list_of(length, values);
    for (int value = -1; value <= length; value++)
        if (search(value, list) != (value >= 0 && value < length)) {
            fprintf(stderr, "search for %d in 0 to %d gave %d\n", value, length - 1, search(value, list));
            exit(1);
        }
    check(list, values, length, "search in length", length);
    free_list(list);
}

int main(void) {
    for (int length = 0; length <= MAX_LENGTH; length++) {
        check_prepend(length);
        check_search(length);
        for (int index = 0; index <= length + 2; index++) check_insert(length, index);
        // The page never deletes past the end (see linked_list.c).
        for (int index = 0; index < length; index++) check_delete(length, index);
    }
    fprintf(stdout, "%ld lists of up to %d nodes\n", cases, MAX_LENGTH + 1);
}
