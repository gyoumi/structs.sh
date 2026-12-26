// Operations for treeSteps' rules on helpers and the way back up (moves, values
// that change, finding a node, looking back), written in other ways than avl.c.
// The tree is a plain BST: `insert` never rotates.
#include <stdlib.h>

//@structs tree(struct node, value: value, left: left, right: right)
struct node {
    int value;
    struct node *left;
    struct node *right;
};

int seen = 0;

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

// Ways to find a node.

struct node *lowest(struct node *from) {
    if (from->left == NULL)
        return from;
    return lowest(from->left);
}

struct node *highest(struct node *from) {
    while (from->right != NULL)
        from = from->right;
    return from;
}

struct node *same(struct node *from) {
    return from;
}

struct node *none(struct node *from) {
    return NULL;
}

//@structs op(see_lowest, "See the lowest on the right")
void see_lowest(struct node *node) {
    if (node == NULL)
        return;
    struct node *found = lowest(node->right);
    if (found != NULL) seen = 1;
}

//@structs op(see_highest, "See the highest on the left")
void see_highest(struct node *node) {
    if (node == NULL)
        return;
    struct node *found = highest(node->left);
    if (found != NULL) seen = 1;
}

//@structs op(see_right, "See the right child")
void see_right(struct node *node) {
    if (node == NULL)
        return;
    struct node *found = same(node->right);
    if (found != NULL) seen = 1;
}

//@structs op(see_itself, "See the node itself")
void see_itself(struct node *node) {
    if (node == NULL)
        return;
    struct node *found = same(node);
    if (found != NULL) seen = 1;
}

//@structs op(see_none, "See no node")
void see_none(struct node *node) {
    if (node == NULL)
        return;
    struct node *found = none(node->right);
    if (found != NULL) seen = 1;
}

// Ways to change a value.

void put(struct node *node, int value) {
    node->value = value;
}

//@structs op(set_value, "Set the root's value", value: int)
struct node *set_value(struct node *node, int value) {
    if (node == NULL)
        return node;
    node->value = value;
    return node;
}

//@structs op(put_value, "Set the root's value through a helper", value: int)
struct node *put_value(struct node *node, int value) {
    if (node == NULL)
        return node;
    put(node, value);
    return node;
}

//@structs op(raise_all, "Raise every value", by: int)
struct node *raise_all(struct node *node, int by) {
    if (node == NULL)
        return node;
    node->value += by;
    node->left = raise_all(node->left, by);
    node->right = raise_all(node->right, by);
    return node;
}

// Ways to change links.

void share_left(struct node *node) {
    node->right->left = node->left;
}

struct node *rotate_left(struct node *node) {
    struct node *new_root = node->right;
    node->right = new_root->left;
    new_root->left = node;
    return new_root;
}

//@structs op(hand_over, "Hand the left child over")
struct node *hand_over(struct node *node) {
    if (node == NULL)
        return node;
    share_left(node);
    node->left = NULL;
    return node;
}

//@structs op(turn_root, "Rotate the root left")
struct node *turn_root(struct node *node) {
    if (node == NULL)
        return node;
    return rotate_left(node);
}

// Ways to come back up.

void look_at(struct node *node) {
    seen += node->value;
}

//@structs op(insert_looking, "Insert, looking at each node on the way up", value: int)
struct node *insert_looking(struct node *node, int value) {
    if (node == NULL)
        return create_new_node(value);
    if (value < node->value)
        node->left = insert_looking(node->left, value);
    else
        node->right = insert_looking(node->right, value);
    look_at(node);
    return node;
}

//@structs op(insert_through, "Insert, returning through a helper", value: int)
struct node *insert_through(struct node *node, int value) {
    if (node == NULL)
        return create_new_node(value);
    if (value < node->value)
        node->left = insert_through(node->left, value);
    else
        node->right = insert_through(node->right, value);
    return same(node);
}

//@structs op(walk_left_looking, "Walk left, looking at each node on the way up")
struct node *walk_left_looking(struct node *node) {
    if (node == NULL)
        return NULL;
    walk_left_looking(node->left);
    look_at(node);
    return node;
}

//@structs op(insert_cutting, "Insert, cutting off each right child on the way up", value: int)
struct node *insert_cutting(struct node *node, int value) {
    if (node == NULL)
        return create_new_node(value);
    node->left = insert_cutting(node->left, value);
    look_at(node);
    return node->right = NULL, node;
}

// Takes the left child away, and ties it and its own left child into a ring.
void knot(struct node *node) {
    struct node *child = node->left;
    node->left = NULL;
    child->left->left = child;
}

//@structs op(tie_off, "Tie the left children into a ring")
struct node *tie_off(struct node *node) {
    knot(node);
    return node;
}

//@structs op(insert_checking, "Insert, with a check on one line that never holds", value: int)
struct node *insert_checking(struct node *node, int value) {
    if (node == NULL)
        return create_new_node(value);
    if (value < node->value)
        node->left = insert_checking(node->left, value);
    else
        node->right = insert_checking(node->right, value);
    look_at(node);
    if (node->value < 0) seen = 0;
    return node;
}

//@structs op(insert_testing, "Insert, with a check that holds but no helper", value: int)
struct node *insert_testing(struct node *node, int value) {
    if (node == NULL)
        return create_new_node(value);
    if (value < node->value)
        node->left = insert_testing(node->left, value);
    else
        node->right = insert_testing(node->right, value);
    if (node->value > 0)
        seen = 1;
    return node;
}

//@structs op(turn_right_child, "Rotate the right child left, through a variable")
struct node *turn_right_child(struct node *node) {
    if (node == NULL)
        return node;
    struct node *top = rotate_left(node->right);
    node->right = top;
    return node;
}
