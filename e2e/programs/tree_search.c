#include <stdlib.h>

// A search that stops as soon as it finds its value (docs/structs-compiler.md,
// section 13): `curr` walks 40, 20, 30 and the search returns at 30, without
// going on to 30's children.

struct node {
    int value;
    struct node *left;
    struct node *right;
};

struct node *node(int value, struct node *left, struct node *right) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->left = left;
    n->right = right;
    return n;
}

struct node *search(struct node *root, int value) {
    struct node *curr = root;
    while (curr != NULL) {
        if (curr->value == value) {
            return curr;
        }
        curr = value < curr->value ? curr->left : curr->right;
    }
    return NULL;
}

int main(void) {
    struct node *root = node(40, node(20, NULL, node(30, NULL, NULL)), NULL);
    struct node *found = search(root, 30);
    return found == NULL;
}
