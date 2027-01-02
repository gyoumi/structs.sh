#include <stdlib.h>

// Letters in a binary tree, drawn as C writes a char (docs/structs-compiler.md,
// section 11). e2e/tests/debugger-trees.spec.ts uses the line marked below.

struct letter {
    char value;
    struct letter *left;
    struct letter *right;
};

struct letter *make(char value) {
    struct letter *l = malloc(sizeof(struct letter));
    l->value = value;
    l->left = NULL;
    l->right = NULL;
    return l;
}

int main(void) {
    struct letter *root = make('m');
    root->left = make('c');
    root->right = make('x');
    root->right->right = make('\n');
    int done = 1; // line 25: m over c and x, and x over '\n'
    return done - 1;
}
