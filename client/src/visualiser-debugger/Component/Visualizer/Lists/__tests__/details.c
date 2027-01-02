#include <stdlib.h>

// Details of drawLists (docs/structs-compiler.md, section 17): a pointer to a
// freed node, a next never set, three kinds of list (an int one, a char one
// and a double one), a doubly linked list whose prev isn't drawn, values
// never set, a real 0, long values, and names in the order declared.

struct node {
    int value;
    struct node *next;
};

struct letter {
    char c;
    struct letter *next;
};

struct real {
    double value;
    struct real *next;
};

struct dnode {
    int value;
    struct dnode *next;
    struct dnode *prev;
};

int main(void) {
    struct node *z = malloc(sizeof(struct node));
    z->value = 9;
    struct node *x = malloc(sizeof(struct node));
    struct node *y = malloc(sizeof(struct node));
    x->value = 0;
    x->next = y;
    y->value = -2147483648;
    y->next = NULL;
    free(y); // @before-free
    x->next = NULL; // @freed
    y = NULL;
    struct node *g = malloc(sizeof(struct node));
    g->next = NULL;
    struct letter *p = malloc(sizeof(struct letter));
    p->c = 'a';
    p->next = malloc(sizeof(struct letter));
    p->next->c = '\n';
    p->next->next = NULL;
    struct real *q = malloc(sizeof(struct real));
    q->value = 3.14159265358979;
    q->next = NULL;
    struct dnode *e = malloc(sizeof(struct dnode));
    struct dnode *f = malloc(sizeof(struct dnode));
    e->value = 1;
    f->value = 2;
    e->next = f;
    e->prev = NULL;
    f->next = NULL;
    f->prev = e;
    struct letter *w = p;
    struct node *v = x;
    struct node *u = z;
    return 0; // @kinds
}
