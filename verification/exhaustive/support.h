// Counts the program's live allocations, so a check can tell a leak, and
// records what it prints. Include before SOURCE.
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static long live_blocks;
static char printed[4096];
static size_t printed_length;

static inline void *counted_malloc(size_t size) {
    void *block = malloc(size);
    if (block != NULL) live_blocks++;
    return block;
}

static inline void *counted_calloc(size_t count, size_t size) {
    void *block = calloc(count, size);
    if (block != NULL) live_blocks++;
    return block;
}

static inline void *counted_realloc(void *block, size_t size) {
    if (block == NULL) live_blocks++;
    return realloc(block, size);
}

static inline void counted_free(void *block) {
    if (block != NULL) live_blocks--;
    free(block);
}

static inline int record_printf(const char *format, ...) {
    va_list args;
    va_start(args, format);
    size_t remaining = sizeof(printed) - printed_length;
    int length = vsnprintf(printed + printed_length, remaining, format, args);
    va_end(args);
    if (length < 0 || (size_t)length >= remaining) {
        fputs(length < 0 ? "Could not format printf output.\n" : "Recorded printf output exceeds the buffer.\n",
              stderr);
        exit(EXIT_FAILURE);
    }
    printed_length += (size_t)length;
    return length;
}

static inline void clear_printed(void) {
    printed_length = 0;
    printed[0] = '\0';
}

static inline void print_values(FILE *out, const char *label, const int values[], int count) {
    fprintf(out, "%s [", label);
    for (int i = 0; i < count; i++) fprintf(out, "%s%d", i ? ", " : "", values[i]);
    fprintf(out, "]\n");
}

#define malloc counted_malloc
#define calloc counted_calloc
#define realloc counted_realloc
#define free counted_free
#define printf record_printf
