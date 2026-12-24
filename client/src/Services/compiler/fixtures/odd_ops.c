// Operations whose runs bst.c's don't cover: two that don't return (a crash
// after inserting, and a loop the statement limit stops), two walks down the
// left side that differ only in taking an argument, a third that carries on
// after it recurses, one with no stops, an insert by a loop instead of
// recursion, and ordinary C written another way than bst.c's: returns on the
// same line as their check, comments and strings that say return, arguments with
// other names, helpers that print and free, and children filled right before left.
#include <stdio.h>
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

void discard(struct node *node) {
    free(node);
}

//@structs op(delete_leaf, "Delete a leaf", value: int)
struct node *delete_leaf(struct node *node, int value) {
    if (node == NULL) return node;
    if (value < node->value)
        node->left = delete_leaf(node->left, value);
    else if (value > node->value)
        node->right = delete_leaf(node->right, value);
    else {
        discard(node);
        return NULL;
    }
    return node;
}

//@structs op(find_between, "Find", target: int, unused: int)
void find_between(struct node *node, int key, int extra) {
    if (node == NULL)
        return;
    if (key < node->value)
        find_between(node->left, key, extra);
    else if (key > node->value)
        find_between(node->right, key, extra);
}

//@structs op(fill_right_after_left, "Look left, fill right", value: int)
struct node *fill_right_after_left(struct node *node, int value) {
    if (node == NULL) {
        if (value < 0)
            return NULL;
        return create_new_node(value);
    }
    node->left = fill_right_after_left(node->left, -1);
    node->right = fill_right_after_left(node->right, value);
    return node;
}

//@structs op(replace_left, "Replace the left leaf", value: int)
struct node *replace_left(struct node *node, int value) {
    if (node == NULL)
        return create_new_node(value);
    if (value > node->value) {
        free(node->left);
        node->left = NULL;
        node->right = replace_left(node->right, value);
    }
    return node;
}

//@structs op(swap_out, "Swap out a parent", value: int)
struct node *swap_out(struct node *node, int value) {
    if (node->left == NULL)
        return node;
    node->left = swap_out(node->left, value);
    if (value < node->value)
        return node;
    struct node *kept = node->left;
    free(node);
    struct node *fresh = create_new_node(value);
    fresh->left = kept;
    return fresh;
}

void show(struct node *node) {
    printf("%d ", node->value);
}

//@structs op(show_all, "Show all")
void show_all(struct node *node) {
    if (node == NULL)
        return;

    show_all(node->left);
    show(node);
    show_all(node->right);
}

//@structs op(walk_left_with_comments, "Walk left, commented")
void walk_left_with_comments(struct node *node) {
    if (node == NULL) // return if empty
        return; /* return to the caller */
    walk_left_with_comments(node->left);
}

//@structs op(walk_left_block_comment, "Walk left, block comment saying return")
void walk_left_block_comment(struct node *node) {
    if (node == NULL) /* stop here,
        return node->left */ return;
    walk_left_block_comment(node->left);
}

//@structs op(walk_left_line_comment_continued, "Walk left, a // comment a backslash continues onto a line with /*")
void walk_left_line_comment_continued(struct node *node) {
    if (node == NULL) // stop \
       here /* is no block comment
        return;
    walk_left_line_comment_continued(node->left);
}

//@structs op(walk_left_printing, "Walk left, printing return")
void walk_left_printing(struct node *node) {
    if (node == NULL && printf("return x") > 0)
        return;
    walk_left_printing(node->left);
}

//@structs op(note_then_rotate, "Look, walk, then rotate left")
struct node *note_then_rotate(struct node *node) {
    if (node == NULL)
        return node;
    struct node *new_root = node->right;
    if (new_root == NULL)
        return node;
    new_root = note_then_rotate(new_root);
    node->right = new_root->left;
    new_root->left = node;
    return new_root;
}
