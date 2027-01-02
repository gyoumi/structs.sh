#include <stdlib.h>

// Pointers hidden in a typedef, `Tree t` and `List l`, get their names drawn
// as `struct tnode *t` would (docs/structs-compiler.md, section 11).
// e2e/tests/debugger-trees.spec.ts uses the line marked below.

struct tnode {
    int key;
    struct tnode *left;
    struct tnode *right;
};

struct lnode {
    int value;
    struct lnode *next;
};

typedef struct tnode *Tree;
typedef struct lnode *List;

Tree leaf(int key) {
    Tree leaf = malloc(sizeof(struct tnode));
    leaf->key = key;
    leaf->left = NULL;
    leaf->right = NULL;
    return leaf;
}

int main(void) {
    Tree t = leaf(20);
    t->left = leaf(10);
    List l = malloc(sizeof(struct lnode));
    l->value = 1;
    l->next = NULL;
    int done = 1; // line 35: t names the tree's root 20, and l the list's node 1
    return done - 1;
}
