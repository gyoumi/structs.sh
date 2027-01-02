#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// Every kind of write the instrumenter reports with structs.written (docs/
// structs-compiler.md, section 12): stores of 1, 2, 4 and 8 bytes, a struct
// copied with memory.copy, and the C library writing with calloc, memset,
// strcpy, scanf and fread.

struct mixed {
    char c;
    short s;
    int i;
    long long l;
    double d;
    char name[8];
};

struct big {
    int values[32];
};

int main(void) {
    struct mixed *m = malloc(sizeof *m);
    m->c = 'x';
    m->s = -2;
    m->i = 7;
    m->l = 1LL << 40;
    m->d = 2.5;
    strcpy(m->name, "abc");
    struct big *p = calloc(1, sizeof *p);
    struct big *q = malloc(sizeof *q);
    *q = *p;
    memset(p, 0, sizeof *p);
    scanf("%d", &m->i);
    fread(m->name, 1, 4, stdin);
    printf("%c %d %d\n", m->c, m->s, q->values[3]);
    return 0;
}
