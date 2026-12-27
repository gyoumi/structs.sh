#include <stdlib.h>

//@structs array(struct array, data: data, size: size)
struct array {
    int *data;
    int size;
    int capacity;
};

//@structs start(create_array)
struct array *create_array(void) {
    struct array *array = malloc(sizeof(struct array));
    array->data = NULL;
    array->size = 0;
    array->capacity = 0;
    return array;
}

static void swap(int *a, int *b) {
    int temp = *a;
    *a = *b;
    *b = temp;
}

//@structs op(append, "Append", value: int, array: root)
void append(int value, struct array *array) {
    if (array->size == array->capacity) {
        int next = array->capacity == 0 ? 8 : array->capacity * 2;
        array->data = realloc(array->data, (size_t)next * sizeof(int));
        array->capacity = next;
    }
    array->data[array->size++] = value;
}

//@structs op(bubble_sort, "Bubble sort", arr: data, arr_size: size)
void bubble_sort(int arr[], int arr_size) {
    for (int i = 0; i < arr_size - 1; i++) {
        int num_swaps = 0;
        for (int j = 0; j < arr_size - i - 1; j++) {
            if (arr[j] > arr[j + 1]) {
                swap(&arr[j], &arr[j + 1]);
                num_swaps++;
            }
        }
        if (num_swaps == 0)
            break;
    }
}

//@structs op(insertionSort, "Insertion sort", a: data, arr_size: size)
void insertionSort(int a[], int arr_size)
{
    for (int i = 1; i < arr_size; i++) {
        int val = a[i];
        for (int j = i; j > 0; j--) {
            if (val >= a[j-1])
                break;
            swap(&a[j], &a[j-1]);
        }
    }
}

//@structs op(selection_sort, "Selection sort", arr: data, arr_size: size)
void selection_sort(int arr[], int arr_size) {
    for (int i = 0; i < arr_size - 1; i++) {
        int min_index = i;
        for (int j = i + 1; j < arr_size; j++) {
            if (arr[j] < arr[min_index])
                min_index = j;
        }
        swap(&arr[min_index], &arr[i]);
    }
}
