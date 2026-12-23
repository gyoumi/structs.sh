#include <stdio.h>
#include <stdlib.h>

// The page's rotate_right says struce. Special case 5 in docs/structs-compiler.md.
#define struce struct

//@structs tree(struct node, value: value, left: left, right: right)
struct node {
    int value;
    struct node *left;
    struct node *right;
};

struct node *create_new_node(int value) {
    struct node *new_node = malloc(sizeof(struct node));
    new_node->value = value;
    new_node->left = NULL;
    new_node->right = NULL;
    return new_node;
}

// Joins two trees whose values are all smaller in left than in right, making
// the smallest node of right the new root.
struct node *tree_join(struct node *left, struct node *right) {
    struct node *curr = right;
    struct node *parent = NULL;
    while (curr->left != NULL) {
        parent = curr;
        curr = curr->left;
    }
    if (parent != NULL) {
        parent->left = curr->right;
        curr->right = right;
    }
    curr->left = left;
    return curr;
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

//@structs op(delete, "Delete", value: int)
struct node *delete(struct node *node, int value) {
    if (node == NULL)
        return node;
    // DOD{u_xahq_mxsaduftye!!}
    struct node *new_root = node;
    if (value < node->value) {
        node->left = delete(node->left, value);
    } else if (value > node->value) {
        node->right = delete(node->right, value);
    } else {
        if (node->left == NULL && node->right == NULL) {
            new_root = NULL;
        } else if (node->left == NULL) {
            new_root = node->right;
        } else if (node->right == NULL) {
            new_root = node->left;
        } else {
            new_root = tree_join(node->left, node->right);
        }
        free(node);
    }
    return new_root;
}

// Rotating needs value in the tree, and its node to have the child that moves
// up: the right one to rotate left, the left one to rotate right.

//@structs op(rotate_left, "Rotate left", value: int)
struct node *rotate_left(struct node *node, int value) {
    if (value == node->value) {
        struct node *new_root = node->right;
        node->right = new_root->left;
        new_root->left = node;
        return new_root;
    } else if (value < node->value) {
        node->left = rotate_left(node->left, value);
    } else if (value > node->value) {
        node->right = rotate_left(node->right, value);
    }
    return node;
}

//@structs op(rotate_right, "Rotate right", value: int)
struct node *rotate_right(struce node *node, int value) {
    if (value == node->value) {
        struct node *new_root = node->left;
        node->left = new_root->right;
        new_root->right = node;
        return new_root;
    } else if (value < node->value) {
        node->left = rotate_right(node->left, value);
    } else if (value > node->value) {
        node->right = rotate_right(node->right, value);
    }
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

//@structs op(preorder_traversal, "Pre-order")
void preorder_traversal(struct node *node) {
    if (node == NULL) 
        return;

    printf("%d ", node->value);
    preorder_traversal(node->left);
    preorder_traversal(node->right);
}

//@structs op(postorder_traversal, "Post-order")
void postorder_traversal(struct node *node) {
    if (node == NULL) 
        return;

    postorder_traversal(node->left);
    postorder_traversal(node->right);
    printf("%d ", node->value);
}
