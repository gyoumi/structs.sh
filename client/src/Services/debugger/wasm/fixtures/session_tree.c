#include <stdio.h>
#include <stdlib.h>

//@structs tree(struct node, value: value, left: left, right: right)
//@structs op(insert, "Insert", value: int)
//@structs op(show, "Show")
//@structs op(remove_min, "Remove min")
//@structs op(mess, "Mess", depth: int, how: int)
//@structs op(grow, "Grow", megabytes: int)

struct node {
    int value;
    struct node *left;
    struct node *right;
};

struct node *create_node(int value) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->left = NULL;
    n->right = NULL;
    printf("+%d", value);
    return n;
}

struct node *insert(struct node *node, int value) {
    if (node == NULL)
        return create_node(value);
    if (value < node->value)
        node->left = insert(node->left, value);
    else
        node->right = insert(node->right, value);
    return node;
}

void show(struct node *node) {
    if (node == NULL)
        return;
    show(node->left);
    printf("%d ", node->value);
    show(node->right);
}

struct node *remove_min(struct node *node) {
    if (node->left == NULL) {
        struct node *right = node->right;
        free(node);
        return right;
    }
    node->left = remove_min(node->left);
    return node;
}

struct node *mess(struct node *node, int depth, int how) {
    int path[8];
    path[depth % 8] = depth;
    if (depth > 0)
        return mess(node, depth - 1, how);
    node->value = path[0] + 99;
    free(node->left);
    node->left = create_node(1);
    node->right->right = create_node(2);
    if (how == 0) {
        struct node *nowhere = NULL;
        nowhere->value = 0;
    }
    if (how == 1) while (1) node->value++;
    while (how == 2) {
        node->value++;
        node->value--;
    }
    return node;
}

void grow(struct node *node, int megabytes) {
    for (int i = 0; i < megabytes; i++) {
        char *block = malloc(1 << 20);
        block[0] = 1;
    }
}
