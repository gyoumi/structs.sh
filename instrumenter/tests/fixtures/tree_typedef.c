#include <stdlib.h>

typedef struct tnode {
    int key;
    struct tnode *lo;
    struct tnode *hi;
} Tree;

Tree *make(int key) {
    Tree *t = malloc(sizeof(Tree));
    t->key = key;
    t->lo = NULL;
    t->hi = NULL;
    return t;
}

int main(void) {
    Tree *root = make(1);
    root->lo = make(0);
    return root->key - 1;
}
