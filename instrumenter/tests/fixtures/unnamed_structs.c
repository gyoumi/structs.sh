#include <stdlib.h>

typedef struct {
    int value;
    void *next;
} Node;

typedef struct {
    int value;
    void *left;
    void *right;
} Leaf;

int main(void) {
    Node *n = malloc(sizeof(Node));
    Leaf *t = malloc(sizeof(Leaf));
    n->value = 1;
    n->next = NULL;
    t->value = 2;
    t->left = NULL;
    t->right = NULL;
    return n->value + t->value - 3;
}
