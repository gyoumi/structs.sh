// Includes every C header the debugger's compiler is expected to offer, so a
// smaller compiler download can't quietly drop one, and calls a little of
// the libraries C programs use most.
#include <complex.h>
#include <ctype.h>
#include <errno.h>
#include <fenv.h>
#include <float.h>
#include <inttypes.h>
#include <iso646.h>
#include <limits.h>
#include <locale.h>
#include <math.h>
#include <stdalign.h>
#include <stdarg.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stdckdint.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <stdnoreturn.h>
#include <string.h>
#include <strings.h>
#include <tgmath.h>
#include <threads.h>
#include <time.h>
#include <uchar.h>
#include <unistd.h>
#include <wchar.h>
#include <wctype.h>

int main(void) {
    char word[8];
    strcpy(word, "abc");
    int *numbers = malloc(2 * sizeof(int));
    numbers[0] = abs(-2);
    numbers[1] = (int)sqrt(16.0);
    printf("%zu %d %d\n", strlen(word), numbers[0], numbers[1]);
    free(numbers);
    return 0;
}
