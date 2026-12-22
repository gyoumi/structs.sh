// Operations whose runs bst.c's don't cover: two that don't return (a crash
// after inserting, and a loop the statement limit stops), two walks down the
// left side that differ only in taking an argument, a third that carries on
// after it recurses, one with no stops, and an insert by a loop instead of
// recursion.
#include <stdlib.h>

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

//@structs op(insert_then_crash, "Insert, then crash", value: int)
struct node *insert_then_crash(struct node *node, int value) {
    node = insert(node, value);
    struct node *nowhere = NULL;
    nowhere->value = value;
    return node;
}

//@structs op(spin, "Spin", value: int)
struct node *spin(struct node *node, int value) {
    while (node != NULL)
        node->value = value;
    return node;
}

//@structs op(walk_left, "Walk left")
void walk_left(struct node *node) {
    if (node == NULL)
        return;
    walk_left(node->left);
}

//@structs op(walk_left_to, "Walk left to", target: int)
void walk_left_to(struct node *node, int target) {
    if (node == NULL)
        return;
    walk_left_to(node->left, target);
}

int total = 0;

//@structs op(walk_left_and_add, "Walk left, adding up")
void walk_left_and_add(struct node *node) {
    if (node == NULL)
        return;
    walk_left_and_add(node->left);
    total += node->value;
}

//@structs op(nothing, "Nothing")
void nothing(struct node *node) {
}

//@structs op(insert_loop, "Insert by a loop", value: int)
struct node *insert_loop(struct node *root, int value) {
    struct node *fresh = create_new_node(value);
    if (root == NULL)
        return fresh;
    struct node *curr = root;
    while (1) {
        if (value < curr->value) {
            if (curr->left == NULL) {
                curr->left = fresh;
                return root;
            }
            curr = curr->left;
        } else {
            if (curr->right == NULL) {
                curr->right = fresh;
                return root;
            }
            curr = curr->right;
        }
    }
}
