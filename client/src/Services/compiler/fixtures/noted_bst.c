// bst.c's insert and inorder_traversal, line for line, on nodes that each
// point to a struct note of their own on the heap. A note has the same fields
// as a node, but it isn't the tree's struct, so treeSteps should give the
// same steps as for bst.c.
#include <stdio.h>
#include <stdlib.h>

struct note {
    int value;
    struct note *left;
    struct note *right;
};

//@structs tree(struct node, value: value, left: left, right: right)
struct node {
    int value;
    struct node *left;
    struct node *right;
    struct note *note;
};

struct node *create_new_node(int value) {
    struct node *new_node = malloc(sizeof(struct node));
    new_node->value = value;
    new_node->left = NULL;
    new_node->right = NULL;
    new_node->note = malloc(sizeof(struct note));
    new_node->note->value = value;
    new_node->note->left = NULL;
    new_node->note->right = NULL;
    return new_node;
}

//@structs op(insert, "Insert", value: int)
struct node *insert(struct node *node, int value) {
    if (node == NULL)
        return create_new_node(value);

    if (value < node->value)
        node->left = insert(node->left, value);
    else if (value > node->value)
        node->right = insert(node->right, value);
    return node;
}

//@structs op(inorder_traversal, "In-order")
void inorder_traversal(struct node *node) {
    if (node == NULL) 
        return;

    inorder_traversal(node->left);
    printf("%d ", node->value);
    inorder_traversal(node->right);
}
