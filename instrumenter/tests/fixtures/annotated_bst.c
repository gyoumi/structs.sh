#include <stdio.h>
#include <stdlib.h>
#define OPEN_BRACE {
#define CLOSE_BRACE }
#define MAX(a, b) ((a) > (b) ? (a) : (b))

//@structs tree(struct node, value: value, left: left, right: right)
//@structs op(insert, "Insert", value: int)
//@structs op(search, "Search", value: int)
//@structs op(count, "Count")
//@structs op(zero, "Zero")

/*
//@structs tree(struct node, value: left, left: right, right: value)
search(struct node *root) {
*/

struct node {
    int value;
    struct node *left;
    struct node *right;
};

struct node *insert(struct node *root, int value);
int count(struct node *root);
static struct node *tree = NULL;

int size_hint(struct node *root) {
    int n = count(root);
    return n + 1;
}

struct node *insert_all(struct node *root, int value) {
    return insert(insert(root, value), value);
}

struct node *reinsert(struct node *root, int value) {
    return insert(root, value);
}

// Finds value: search(struct node *root, int value) {
/* search(struct node *root, int value) { */
struct node *
search(struct node *root, int value) {
    const char *open = "/* { (";
    // a line comment with /* in it
    //@structs root(tree)
    const char *close = "} */ //@structs root(other)";
    const char *backslash = "\\";
    char quote = '"';
    char apostrophe = '\'';
    char brace = '}';
    /* a } brace { in a comment */
    if (root == NULL || root->value == value) {
        return root;
    }
    if (value < root->value) {
        return search(root->left, value);
    }
    return search(root->right, value);
}

int zero(void) { return 0; }

struct node *insert(struct node *root, int value) {
    if (root == NULL) {
        struct node *n = malloc(sizeof(struct node));
        n->value = value;
        n->left = NULL;
        n->right = NULL;
        return n;
    }
    if (value < root->value) {
        root->left = insert(root->left, value);
    } else {
        root->right = insert(root->right, value);
    }
    return root;
}

int count(struct node *root)
{
    if (root == NULL) {
        return 0;
    }
    return 1 + count(root->left) + count(root->right);
}

int main(void) {
    printf("%s\n", "//@structs root(tree)");
    tree = insert(tree, 5);
    tree = insert_all(tree, 3);
    tree = reinsert(tree, 8);
    printf("%d %d %d\n", count(tree), size_hint(tree), zero());
    return search(tree, 3) == NULL;
}
