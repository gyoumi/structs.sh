#include <stdio.h>
#include <stdlib.h>

//@structs tree(struct node, value: value, left: left, right: right)
struct node {
    int value;
    int height;
    struct node *left;
    struct node *right;
};

struct node *create_new_node(int value) {
    struct node *new_node = malloc(sizeof(struct node));
    new_node->value = value;
    new_node->height = 1;
    new_node->left = NULL;
    new_node->right = NULL;
    return new_node;
}

int height(struct node *node) {
    return node == NULL ? 0 : node->height;
}

void update_height(struct node *node) {
    int left = height(node->left);
    int right = height(node->right);
    node->height = (left > right ? left : right) + 1;
}

// How much taller the left subtree is than the right.
int get_balance(struct node *node) {
    return height(node->left) - height(node->right);
}

struct node *rotate_left(struct node *node) {
    struct node *new_root = node->right;
    node->right = new_root->left;
    new_root->left = node;
    update_height(node);
    update_height(new_root);
    return new_root;
}

struct node *rotate_right(struct node *node) {
    struct node *new_root = node->left;
    node->left = new_root->right;
    new_root->right = node;
    update_height(node);
    update_height(new_root);
    return new_root;
}

struct node *find_min(struct node *node) {
    while (node->left != NULL)
        node = node->left;
    return node;
}

//@structs op(insert, "Insert", value: int)
struct node *insert(struct node *node, int value) {
    if (node == NULL)
        return create_new_node(value);
    if (value < node->value)
        node->left = insert(node->left, value);
    else if (value > node->value)
        node->right = insert(node->right, value);
    else if (value == node->value)
        return node;

    update_height(node);
    int balance = get_balance(node);
    if (balance > 1) {
        if (value > node->left->value)
            node->left = rotate_left(node->left);
        return rotate_right(node);
    } else if (balance < -1) {
        if (value < node->right->value)
            node->right = rotate_right(node->right);
        return rotate_left(node);
    } else {
        return node;
    }
}

//@structs op(delete, "Delete", value: int)
struct node *delete(struct node *node, int value) {
    if (node == NULL) {
        return node;
    } else if (value < node->value) {
        node->left = delete(node->left, value);
    } else if (value > node->value) {
        node->right = delete(node->right, value);
    } else {
        if (node->left == NULL) {
            struct node *temp = node->right;
            free(node);
            return temp;
        } else if (node->right == NULL) {
            struct node *temp = node->left;
            free(node);
            return temp;
        } else {
            struct node *successor = find_min(node->right);
            node->value = successor->value;
            node->right = delete(node->right, successor->value);
        }
    }

    update_height(node);
    int balance = get_balance(node);
    if (balance > 1) {
        if (get_balance(node->left) < 0) {
            node->left = rotate_left(node->left);
        }
        return rotate_right(node);
    } else if (balance < -1) {
        if (get_balance(node->right) > 0) {
            node->right = rotate_right(node->right);
        }
        return rotate_left(node);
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
