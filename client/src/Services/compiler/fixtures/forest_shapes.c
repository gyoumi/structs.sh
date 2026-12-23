#include <stdio.h>
#include <stdlib.h>

// Shapes a program's nodes take while it runs, for drawForest's tests. main
// reads which scenario to run, so each is recorded on a fresh heap. The
// comments ending a line name the step the tests check, which is the state
// as that line starts.

struct node {
    int value;
    int height;
    struct node *left;
    struct node *right;
};

struct twig {
    char name[8];
    struct twig *l;
    struct twig *r;
};

struct big {
    long double weight;
    struct big *left;
    struct big *right;
};

struct list {
    int value;
    struct list *next;
};

struct node *new_node(int value) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->height = 1;
    n->left = NULL;
    n->right = NULL;
    return n;
}

void rotation(void) {
    struct node *root = new_node(50);
    root->left = new_node(30);
    root->right = new_node(70);
    root->left->left = new_node(20);
    root->left->right = new_node(40);
    struct node *l = root->left;
    root->left = l->right;
    l->right = root; // @two-parents
    root = l; // @rotated
}

struct node *delete(struct node *root, int value) {
    if (root == NULL) {
        return NULL;
    }
    if (value < root->value) {
        root->left = delete(root->left, value);
    } else if (value > root->value) {
        root->right = delete(root->right, value);
    } else if (root->left == NULL) {
        struct node *right = root->right;
        free(root);
        return right; // @freed-leaf
    } else if (root->right == NULL) {
        struct node *left = root->left;
        free(root);
        return left;
    } else {
        struct node *min = root->right;
        while (min->left != NULL) {
            min = min->left;
        }
        root->value = min->value;
        root->right = delete(root->right, min->value);
    }
    return root;
}

void delete_two_children(void) {
    struct node *root = new_node(50);
    root->left = new_node(30);
    root->right = new_node(70);
    root->right->left = new_node(60);
    root->right->right = new_node(80);
    root = delete(root, 50);
    root->height = 2; // @deleted
}

void reuse(void) {
    struct node *root = new_node(50);
    root->left = new_node(30);
    root->left->right = new_node(40);
    root->right = new_node(70);
    struct node *old = root->left;
    root->left = old->right;
    free(old); // @before-free
    struct node *n = malloc(sizeof(struct node)); // @before-malloc
    n->value = 60;
    n->left = NULL; // @reused
    n->right = NULL;
    root->right->left = n; // @cleared
}

void freed_links(void) {
    struct node *a = new_node(1);
    a->left = new_node(2);
    a->right = new_node(3);
    free(a->left);
    free(a->right); // @one-freed
    a->value = 4; // @both-freed
}

void same_child(void) {
    struct node *a = new_node(10);
    struct node *c = new_node(20);
    a->left = c;
    a->right = c;
    a->value = 11; // @same-child
}

void self_link(void) {
    struct node *a = new_node(10);
    a->left = a;
    a->right = new_node(20); // @self
    a->value = 11; // @self-and-child
}

void cycles(void) {
    struct node *a = new_node(1);
    struct node *b = new_node(2);
    a->left = b;
    b->right = a;
    struct node *c = new_node(3); // @cycle
    b->left = c;
    struct node *r = new_node(9); // @tail-below
    r->right = a;
    r->value = 10; // @tail-above
}

void two_cycles(void) {
    struct node *c = new_node(3);
    struct node *d = new_node(4);
    struct node *a = new_node(1);
    struct node *b = new_node(2);
    c->left = d;
    d->right = c;
    a->left = b;
    b->right = a;
    a->right = c; // @two-cycles
    a->value = 5; // @cycle-above-cycle
}

void two_trees(void) {
    struct node *single = new_node(99);
    struct node *first = new_node(20);
    first->left = new_node(10);
    first->right = new_node(30);
    struct node *second = new_node(60);
    second->left = new_node(50);
    second->right = new_node(70);
    single->height = 2; // @two-trees
}

void mixed(void) {
    struct node *n = new_node(5);
    n->right = new_node(6);
    struct twig *t = malloc(sizeof(struct twig));
    snprintf(t->name, sizeof t->name, "ab");
    t->r = NULL;
    t->l = malloc(sizeof(struct twig));
    snprintf(t->l->name, sizeof t->l->name, "cd");
    t->l->l = NULL;
    t->l->r = NULL;
    struct big *g = malloc(sizeof(struct big));
    g->weight = 1.5;
    g->left = NULL;
    g->right = NULL;
    struct list *list = malloc(sizeof(struct list));
    list->value = 7;
    list->next = malloc(sizeof(struct list));
    list->next->value = 8;
    list->next->next = NULL;
    struct node on_stack = {1, 1, NULL, NULL};
    on_stack.left = n;
    n->height = 2; // @mixed
}

int main(void) {
    int scenario = 0;
    scanf("%d", &scenario);
    if (scenario == 1) {
        rotation();
    } else if (scenario == 2) {
        delete_two_children();
    } else if (scenario == 3) {
        reuse();
    } else if (scenario == 4) {
        freed_links();
    } else if (scenario == 5) {
        same_child();
    } else if (scenario == 6) {
        self_link();
    } else if (scenario == 7) {
        cycles();
    } else if (scenario == 8) {
        two_cycles();
    } else if (scenario == 9) {
        two_trees();
    } else {
        mixed();
    }
    return 0;
}
