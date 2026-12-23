// bst.c's insert, delete and rotate_left, line for line, with every name
// changed: the functions, the struct (seen through a typedef), its fields (in
// another order), the parameters and the variables. treeSteps should give the
// same steps for it as for bst.c.
#include <stdlib.h>

//@structs tree(Leaf, value: key, left: lo, right: hi)
typedef struct leaf {
    struct leaf *hi;
    int key;
    struct leaf *lo;
} Leaf;

Leaf *sprout(int key) {
    Leaf *fresh = malloc(sizeof(Leaf));
    fresh->key = key;
    fresh->lo = NULL;
    fresh->hi = NULL;
    return fresh;
}

Leaf *graft(Leaf *lower, Leaf *upper) {
    Leaf *at = upper;
    Leaf *above = NULL;
    while (at->lo != NULL) {
        above = at;
        at = at->lo;
    }
    if (above != NULL) {
        above->lo = at->hi;
        at->hi = upper;
    }
    at->lo = lower;
    return at;
}

//@structs op(plant, "Plant", wanted: int)
Leaf *plant(Leaf *here, int wanted) {
    if (here == NULL)
        return sprout(wanted);

    if (wanted < here->key)
        here->lo = plant(here->lo, wanted);
    else if (wanted > here->key)
        here->hi = plant(here->hi, wanted);
    return here;
}

//@structs op(uproot, "Uproot", wanted: int)
Leaf *uproot(Leaf *here, int wanted) {
    if (here == NULL)
        return here;
    // Keeps the lines level with bst.c, which has a comment here.
    Leaf *top = here;
    if (wanted < here->key) {
        here->lo = uproot(here->lo, wanted);
    } else if (wanted > here->key) {
        here->hi = uproot(here->hi, wanted);
    } else {
        if (here->lo == NULL && here->hi == NULL) {
            top = NULL;
        } else if (here->lo == NULL) {
            top = here->hi;
        } else if (here->hi == NULL) {
            top = here->lo;
        } else {
            top = graft(here->lo, here->hi);
        }
        free(here);
    }
    return top;
}

//@structs op(spin_left, "Spin left", wanted: int)
Leaf *spin_left(Leaf *here, int wanted) {
    if (wanted == here->key) {
        Leaf *top = here->hi;
        here->hi = top->lo;
        top->lo = here;
        return top;
    } else if (wanted < here->key) {
        here->lo = spin_left(here->lo, wanted);
    } else if (wanted > here->key) {
        here->hi = spin_left(here->hi, wanted);
    }
    return here;
}
