#include <stdlib.h>

// The program the Configure panel's tests show (section 11 of
// docs/structs-compiler.md). Its types and the state at the line marked
// @state are in rolesProgram.ts; treeOptions.test.ts checks them against a
// recording of this file.

typedef struct node *Tree;
typedef struct node {
    int height;
    int key;
    Tree left;
    Tree right;
} Node;
struct list { int value; struct list *next; };
struct pair { char tag; int value; struct pair *a; struct pair *b; };
struct point { int x; int y; };

int main(void) {
    Tree t = malloc(sizeof(Node));
    t->height = 1;
    t->key = 7;
    t->left = NULL;
    t->right = NULL;
    Node *root = t;
    struct node *spare = NULL;
    struct list *l = malloc(sizeof(struct list));
    l->value = 4;
    l->next = NULL;
    struct list *none = NULL;
    struct pair *p = NULL;
    struct point here = {1, 2};
    int x = 3;
    int *px = &x;
    return here.x - 1; // @state
}
