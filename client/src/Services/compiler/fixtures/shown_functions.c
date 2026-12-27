// Array operations that show other functions than their own, for
// arraySteps.shownFunctions.test.ts.
#include <stdlib.h>

//@structs array(struct array, data: data, size: size)
struct array {
    int *data;
    int size;
};

//@structs start(create_array)
struct array *create_array(void) {
    struct array *array = malloc(sizeof(struct array));
    array->data = NULL;
    array->size = 0;
    return array;
}

//@structs op(append, "Append", value: int, array: root)
void append(int value, struct array *array) {
    array->data = realloc(array->data, (size_t)(array->size + 1) * sizeof(int));
    array->data[array->size++] = value;
}

static void exchange(int *a, int *b) {
    int held = *a;
    *a = *b;
    *b = held;
}

static void flip(int a[], int i, int j) {
    int held = a[i];
    a[i] = a[j];
    a[j] = held;
}

static void reverse(int a[], int lo, int hi) {
    if (hi <= lo) return;
    flip(a, lo, hi);
    reverse(a, lo + 1, hi - 1);
}

//@structs op(run_reverse, "Reverse", arr: data, n: size)
//@structs code(run_reverse, reverse, flip)
void run_reverse(int arr[], int n) {
    int first = arr[0];
    reverse(arr, 0, n - 1);
    first = arr[n - 1];
}

//@structs op(run_reverse_only, "Reverse, without flip", arr: data, n: size)
//@structs code(run_reverse_only, reverse)
void run_reverse_only(int arr[], int n) {
    reverse(arr, 0, n - 1);
}

static void sink(int a[], int n) {
    if (n < 2) return;
    if (a[n - 2] > a[n - 1])
        exchange(&a[n - 2], &a[n - 1]);
    sink(a, n - 1);
}

//@structs op(run_sink, "Sink", arr: data, n: size)
//@structs code(run_sink, sink)
void run_sink(int arr[], int n) {
    sink(arr, n);
}

static int count_over(int a[], int least, int i, int n) {
    if (i == n) return 0;
    return (a[i] > least) + count_over(a, least, i + 1, n);
}

//@structs op(run_count, "Count over", arr: data, n: size)
//@structs code(run_count, count_over, run_count)
int run_count(int arr[], int n) {
    int first = arr[0];
    return count_over(arr, first, 0, n);
}

static int is_set(int a[]) {
    if (a[0])
        return 1;
    return 0;
}

//@structs op(run_write_after, "Write after", arr: data, n: size)
//@structs code(run_write_after, is_set)
void run_write_after(int arr[], int n) {
    is_set(arr);
    arr[n - 1] = 9;
}

//@structs op(run_write_before, "Write before", arr: data, n: size)
//@structs code(run_write_before, is_set)
void run_write_before(int arr[], int n) {
    arr[n - 1] = 9;
    is_set(arr);
}
