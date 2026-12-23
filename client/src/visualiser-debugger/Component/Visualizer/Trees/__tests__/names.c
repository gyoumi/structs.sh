#include <stdlib.h>

// A tree whose links are a typedef'd pointer, a list, and pointers of every
// kind, for drawTrees' names and places (docs/structs-compiler.md, section 11).

typedef struct node *Tree;
struct node { int value; Tree left; Tree right; };
struct list { int value; struct list *next; };

int visit(struct node *at, Tree other) {
    int seen = at->value; // @visit
    return seen + other->value;
}

int main(void) {
    struct node *root = calloc(1, sizeof(struct node));
    root->value = 5;
    root->left = calloc(1, sizeof(struct node));
    root->left->value = 3;
    struct node *n = root;
    Tree t = root->left;
    struct list *l = calloc(1, sizeof(struct list));
    l->value = 9;
    int x = 1;
    int *px = &x;
    struct node *gone = NULL;
    int sum = visit(root->left, root);
    return sum - 8; // @names
}
