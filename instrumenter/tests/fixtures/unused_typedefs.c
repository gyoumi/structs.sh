#include <stdlib.h>

typedef struct node {
    int value;
    struct node *next;
} Node;

typedef struct tnode {
    int value;
    struct tnode *left;
    struct tnode *right;
} Tree;

int main(void) {
    struct node *n = malloc(sizeof(Node));
    struct tnode *t = malloc(sizeof(Tree));
    n->value = 1;
    n->next = NULL;
    t->value = 2;
    t->left = NULL;
    t->right = NULL;
    return n->value + t->value - 3;
}
