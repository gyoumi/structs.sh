// Runs every sort on every array of up to MAX_LENGTH values, ties included. The
// sorts only compare values, so these cover any ints in arrays that long.
#include "support.h"
#include SOURCE

#define MAX_LENGTH 7

typedef void (*Sort)(int[], int);
static const struct {
    const char *name;
    Sort sort;
} SORTS[] = {
    {"bubble_sort", bubble_sort},
    {"insertionSort", insertionSort},
    {"selection_sort", selection_sort},
    {"run_merge_sort", run_merge_sort},
    {"run_quicksort", run_quicksort},
};
#define SORT_COUNT (int)(sizeof(SORTS) / sizeof(SORTS[0]))

static int compare(const void *a, const void *b) {
    return *(const int *)a - *(const int *)b;
}

static void fail(const char *name, const int input[], const int expected[], const int actual[], int length) {
    fprintf(stderr, "%s sorted wrongly\n", name);
    print_values(stderr, "  input:   ", input, length);
    print_values(stderr, "  expected:", expected, length);
    print_values(stderr, "  actual:  ", actual, length);
    exit(1);
}

static void check_sorts(const int input[], int length) {
    int expected[MAX_LENGTH];
    memcpy(expected, input, sizeof(expected));
    qsort(expected, (size_t)length, sizeof(int), compare);
    for (int s = 0; s < SORT_COUNT; s++) {
        // Exactly as long as the array, so the sanitiser sees any read past it.
        int *actual = malloc((size_t)length * sizeof(int));
        long blocks = live_blocks;
        for (int i = 0; i < length; i++) actual[i] = input[i];
        SORTS[s].sort(actual, length);
        for (int i = 0; i < length; i++)
            if (actual[i] != expected[i]) fail(SORTS[s].name, input, expected, actual, length);
        if (live_blocks != blocks) {
            fprintf(stderr, "%s leaked %ld blocks\n", SORTS[s].name, live_blocks - blocks);
            exit(1);
        }
        free(actual);
    }
}

static void check_append(void) {
    struct array *array = create_array();
    for (int count = 0; count < 100; count++) {
        append(count, array);
        for (int i = 0; i <= count; i++)
            if (array->size != count + 1 || array->data[i] != i) {
                fprintf(stderr, "append: value %d is wrong after appending 0 to %d\n", i, count);
                exit(1);
            }
    }
    free(array->data);
    free(array);
}

int main(void) {
    long cases = 0;
    check_append();
    for (int length = 0; length <= MAX_LENGTH; length++) {
        int values[MAX_LENGTH] = {0};
        for (int at = 0; at >= 0;) {
            check_sorts(values, length);
            cases++;
            at = length - 1;
            while (at >= 0 && ++values[at] == length) values[at--] = 0;
        }
    }
    fprintf(stdout, "%ld arrays of up to %d values, with %d sorts\n", cases, MAX_LENGTH, SORT_COUNT);
}
