#include <stdlib.h>

// A real 0 in a tree and in a list (docs/structs-compiler.md, section 12).
// A value never written is drawn as ??, and a 0 written as 0.
// e2e/tests/debugger-real-zero.spec.ts uses the lines marked below.

struct tnode {
    int key;
    struct tnode *left;
    struct tnode *right;
};

struct lnode {
    int value;
    struct lnode *next;
};

int main(void) {
    struct tnode *root = malloc(sizeof(struct tnode));
    root->left = NULL;
    root->right = NULL;
    root->key = 0; // line 22: root's key is never written yet: ??
    struct lnode *list = malloc(sizeof(struct lnode)); // line 23: root's key is 0
    list->next = NULL;
    list->value = 0; // line 25: the list node's value is never written yet: ??
    int done = 1; // line 26: the list node's value is 0
    return done - 1;
}
