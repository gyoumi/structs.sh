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

void merge_sort(int arr[], int low, int high, int tmp[]) {
    if (high <= low) {
        return;
    }
    int mid = (low + high) / 2;
    
    merge_sort(arr, low, mid, tmp);
    merge_sort(arr, mid + 1, high, tmp);

    int left = low, right = mid+1, k = 0;
    // scan both segments, copying to tmp
    while (left <= mid && right <= high) {
        if (arr[left] <= arr[right])
            tmp[k++] = arr[left++];
        else
            tmp[k++] = arr[right++];
    }
    // copy items from unfinished segment
    while (left <= mid) tmp[k++] = arr[left++];
    while (right <= high) tmp[k++] = arr[right++];

    //copy tmp back to main array
    for (left = low, k = 0; left <= high; left++, k++)
        arr[left] = tmp[k];
}

//@structs op(run_merge_sort, "Merge sort", arr: data, arr_size: size)
//@structs code(run_merge_sort, merge_sort)
void run_merge_sort(int arr[], int arr_size) {
    int *tmp = malloc((size_t)arr_size * sizeof(int));
    merge_sort(arr, 0, arr_size - 1, tmp);
    free(tmp);
}

int partition(int a[], int lo, int hi)
{
   int v = a[lo];  // pivot
   int  i = lo+1, j = hi;
   for (;;) {
      while (a[i] <= v && i < j) i++;
      while (v < a[j] && j > i) j--;
      if (i == j) break;
      swap(&a[i], &a[j]);
   }
   j = a[i] < v ? i : i-1;
   swap(&a[lo], &a[j]);
   return j;
}

void quicksort(int a[], int lo, int hi)
{
   int i; // index of pivot
   if (hi <= lo) return;
   i = partition(a, lo, hi);
   quicksort(a, lo, i-1);
   quicksort(a, i+1, hi);
}

//@structs op(run_quicksort, "Quick sort", arr: data, arr_size: size)
//@structs code(run_quicksort, quicksort, partition)
void run_quicksort(int arr[], int arr_size) {
    quicksort(arr, 0, arr_size - 1);
}
